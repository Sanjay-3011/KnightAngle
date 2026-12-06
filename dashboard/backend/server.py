"""
KnightAngle AWS-Ready Dashboard & Telemetry Backend Server.

Endpoints:
- GET  /                    -> Technician Dashboard Mobile Web App
- GET  /api/health          -> Health check for AWS ALB / ECS / App Runner
- GET  /api/state           -> Full state snapshot
- GET  /api/vehicles        -> Vehicle profile catalog
- GET  /api/sessions        -> Calibration history list
- GET  /api/sessions/{id}   -> Specific calibration session report
- PATCH /api/sessions/{id}  -> Update vehicle/workshop metadata on report
- POST /api/command         -> Send control command to active session
- GET  /api/frames/{feed}   -> Latest JPEG frame (traditional | smart | oem)
- WS   /ws/dashboard        -> Real-time state + frame stream to Technician Dashboard
- WS   /ws/module           -> Real-time uplink from Simulation / Raspberry Pi 5
"""

import asyncio
import json
import os
from typing import Any, Dict

from aiohttp import WSMsgType, web

from .config import CORS_ORIGIN, HOST, MODULE_TOKEN, PORT, VEHICLES
from .sim_state import CalibrationStateManager
from .storage import get_session, init_db, list_sessions, update_session

FRONTEND_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "frontend")


@web.middleware
async def cors_middleware(request: web.Request, handler):
    if request.method == "OPTIONS":
        resp = web.Response(status=204)
    else:
        resp = await handler(request)
    resp.headers["Access-Control-Allow-Origin"] = CORS_ORIGIN
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, PATCH, OPTIONS"
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    resp.headers["Access-Control-Allow-Private-Network"] = "true"
    if request.path == "/" or request.path.startswith("/static/"):
        resp.headers["Cache-Control"] = "no-store"
    return resp


def create_app() -> web.Application:
    init_db()
    manager = CalibrationStateManager()

    app = web.Application(middlewares=[cors_middleware])
    app["manager"] = manager

    async def index_handler(request: web.Request) -> web.FileResponse:
        return web.FileResponse(os.path.join(FRONTEND_DIR, "index.html"))

    async def health_handler(request: web.Request) -> web.Response:
        return web.json_response(
            {
                "status": "ok",
                "service": "knightangle-dashboard-backend",
                "module_connected": manager.module_connected,
                "dashboard_clients": len(manager.dashboard_clients),
            }
        )

    async def state_handler(request: web.Request) -> web.Response:
        inc = request.query.get("include_frames", "0") in ("1", "true", "yes")
        return web.json_response(manager.get_public_state(include_frames=inc))

    async def vehicles_handler(request: web.Request) -> web.Response:
        return web.json_response({"vehicles": VEHICLES})

    async def sessions_list_handler(request: web.Request) -> web.Response:
        limit = int(request.query.get("limit", "50"))
        return web.json_response({"sessions": list_sessions(limit=limit)})

    async def session_detail_handler(request: web.Request) -> web.Response:
        sid = request.match_info["id"]
        rec = get_session(sid)
        if rec is None:
            return web.json_response({"error": "Session not found"}, status=404)
        return web.json_response({"session": rec})

    async def session_patch_handler(request: web.Request) -> web.Response:
        sid = request.match_info["id"]
        try:
            body = await request.json()
        except Exception:
            return web.json_response({"error": "Invalid JSON"}, status=400)
        rec = update_session(sid, body)
        if rec is None:
            return web.json_response({"error": "Session not found"}, status=404)
        if manager.last_completed_session and manager.last_completed_session.get("id") == rec["id"]:
            manager.last_completed_session = rec
        return web.json_response({"session": rec})

    async def command_handler(request: web.Request) -> web.Response:
        try:
            body: Dict[str, Any] = await request.json()
        except Exception:
            return web.json_response({"error": "Invalid JSON"}, status=400)
        result = await manager.handle_dashboard_command(body)
        status = 200 if result.get("ok") else 400
        return web.json_response(result, status=status)

    async def frame_handler(request: web.Request) -> web.Response:
        feed = request.match_info["feed"]
        if feed not in ("traditional", "smart", "oem"):
            return web.Response(status=404, text="Unknown feed")
        img_bytes = manager.frames_bytes.get(feed)
        if not img_bytes:
            return web.Response(status=204)
        return web.Response(body=img_bytes, content_type="image/jpeg", headers={"Cache-Control": "no-store"})

    async def dashboard_ws_handler(request: web.Request) -> web.WebSocketResponse:
        ws = web.WebSocketResponse(max_msg_size=16 * 1024 * 1024, heartbeat=20.0)
        await ws.prepare(request)
        manager.dashboard_clients.add(ws)
        try:
            await ws.send_json(manager.get_public_state(include_frames=True))
            async for msg in ws:
                if msg.type == WSMsgType.TEXT:
                    try:
                        data = json.loads(msg.data)
                    except Exception:
                        continue
                    if data.get("type") == "command":
                        await manager.handle_dashboard_command(data)
        finally:
            manager.dashboard_clients.discard(ws)
        return ws

    async def module_ws_handler(request: web.Request) -> web.WebSocketResponse:
        if MODULE_TOKEN:
            auth = request.headers.get("Authorization", "")
            q_token = request.query.get("token", "")
            if auth != f"Bearer {MODULE_TOKEN}" and q_token != MODULE_TOKEN:
                return web.Response(status=401, text="Unauthorized module")

        ws = web.WebSocketResponse(max_msg_size=16 * 1024 * 1024, heartbeat=15.0)
        await ws.prepare(request)
        await manager.on_module_connected(ws)
        print("[Backend] ADAS Module / Simulation connected on /ws/module", flush=True)
        try:
            async for msg in ws:
                if msg.type == WSMsgType.TEXT:
                    try:
                        data = json.loads(msg.data)
                    except Exception:
                        continue
                    await manager.handle_module_message(data, ws=ws)
        finally:
            await manager.on_module_disconnected(ws)
        return ws

    async def on_startup(app: web.Application) -> None:
        app["heartbeat_task"] = asyncio.create_task(manager.check_heartbeat_loop())

    async def on_cleanup(app: web.Application) -> None:
        task = app.get("heartbeat_task")
        if task:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass

    app.on_startup.append(on_startup)
    app.on_cleanup.append(on_cleanup)

    app.router.add_get("/", index_handler)
    app.router.add_get("/api/health", health_handler)
    app.router.add_get("/api/state", state_handler)
    app.router.add_get("/api/vehicles", vehicles_handler)
    app.router.add_get("/api/sessions", sessions_list_handler)
    app.router.add_get("/api/sessions/{id}", session_detail_handler)
    app.router.add_patch("/api/sessions/{id}", session_patch_handler)
    app.router.add_post("/api/command", command_handler)
    app.router.add_get("/api/frames/{feed}", frame_handler)
    app.router.add_get("/ws/dashboard", dashboard_ws_handler)
    app.router.add_get("/ws/module", module_ws_handler)
    app.router.add_static("/static", FRONTEND_DIR, show_index=False)

    return app


def main() -> None:
    app = create_app()
    print(f"[KnightAngle Backend] Serving Technician Dashboard at http://{HOST}:{PORT}", flush=True)
    web.run_app(app, host=HOST, port=PORT, print=None)


if __name__ == "__main__":
    main()
