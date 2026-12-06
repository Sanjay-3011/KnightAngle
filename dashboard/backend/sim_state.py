"""
KnightAngle Real-Time Calibration State Manager.
Bridges connected ADAS Module / Simulation (/ws/module) with Technician Dashboard (/ws/dashboard).
"""

import asyncio
import base64
import math
import time
from datetime import datetime
from typing import Any, Dict, List, Optional, Set

from aiohttp import web

from .config import HEARTBEAT_TIMEOUT_SEC, MODULE_DEFAULT_INFO, VEHICLE_BY_ID
from .storage import create_session


def _now_hms() -> str:
    return datetime.now().strftime("%H:%M:%S")


class CalibrationStateManager:
    def __init__(self) -> None:
        self.module_ws: Optional[web.WebSocketResponse] = None
        self.dashboard_clients: Set[web.WebSocketResponse] = set()

        self.module_connected: bool = False
        self.last_heartbeat: float = 0.0
        self.module_info: Dict[str, Any] = dict(MODULE_DEFAULT_INFO)
        self.sensors: Dict[str, bool] = {"imu1": False, "cam": False, "imu2": False}

        self.selected_vehicle_id: str = "nexon"
        self.flow_state: str = "ready"  # ready | scanning | auto_correcting | ready_to_calibrate | calibrating | complete_modal | finished
        self.progress: int = 0
        self.concise_strip: str = "Ready to scan"
        self.active_tab: str = "oem"

        # Live raw simulation telemetry
        self.live_telemetry: Dict[str, Any] = {
            "imu1_pitch": 0.0,
            "imu1_roll": 0.0,
            "imu2_pitch": 0.0,
            "imu2_roll": 0.0,
            "mount_pitch": 0.0,
            "mount_roll": 0.0,
            "env_pitch": 0.0,
            "env_roll": 0.0,
            "residual_pitch": 0.0,
            "residual_roll": 0.0,
            "keystone_pct": 0.0,
            "floor_pitch": 0.0,
            "floor_roll": 0.0,
            "compensation_enabled": False,
            "marker_locked": False,
            "fps": 0.0,
        }

        # Captured values shown in the 2x2 cards (None -> "--")
        self.cards: Dict[str, Optional[Dict[str, float]]] = {
            "imu1": None,
            "imu2": None,
            "mount": None,
            "env": None,
        }

        self.logs: List[str] = []
        self.frames_b64: Dict[str, Optional[str]] = {
            "traditional": None,
            "smart": None,
            "oem": None,
        }
        self.frames_bytes: Dict[str, Optional[bytes]] = {
            "traditional": None,
            "smart": None,
            "oem": None,
        }

        self.last_completed_session: Optional[Dict[str, Any]] = None
        self._calib_start_ts: float = 0.0
        self._workflow_task: Optional[asyncio.Task] = None

    def append_log(self, message: str) -> None:
        entry = f"{_now_hms()} {message}"
        self.logs.append(entry)
        if len(self.logs) > 40:
            self.logs = self.logs[-40:]

    def get_public_state(self, include_frames: bool = False) -> Dict[str, Any]:
        vehicle = VEHICLE_BY_ID.get(self.selected_vehicle_id, VEHICLE_BY_ID["nexon"])
        payload: Dict[str, Any] = {
            "type": "state",
            "module_connected": self.module_connected,
            "module_info": self.module_info,
            "sensors": self.sensors,
            "selected_vehicle": vehicle,
            "flow_state": self.flow_state,
            "progress": self.progress,
            "concise_strip": self.concise_strip,
            "active_tab": self.active_tab,
            "live_telemetry": self.live_telemetry,
            "cards": self.cards,
            "logs": self.logs,
            "last_completed_session": self.last_completed_session,
            "has_frames": {k: (v is not None) for k, v in self.frames_b64.items()},
        }
        if include_frames:
            payload["frames"] = self.frames_b64
        return payload

    async def broadcast_dashboard(self, message: Dict[str, Any]) -> None:
        if not self.dashboard_clients:
            return
        dead: List[web.WebSocketResponse] = []
        for ws in list(self.dashboard_clients):
            try:
                await ws.send_json(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.dashboard_clients.discard(ws)

    async def broadcast_state(self, include_frames: bool = False) -> None:
        await self.broadcast_dashboard(self.get_public_state(include_frames=include_frames))

    async def send_to_module(self, message: Dict[str, Any]) -> bool:
        if self.module_ws is not None and not self.module_ws.closed:
            try:
                await self.module_ws.send_json(message)
                return True
            except Exception:
                return False
        return False

    async def on_module_connected(self, ws: web.WebSocketResponse, info: Optional[Dict[str, Any]] = None) -> None:
        self.module_ws = ws
        was_connected = self.module_connected
        self.module_connected = True
        self.last_heartbeat = time.monotonic()
        if info:
            self.module_info.update(info)
        self.sensors = {"imu1": True, "cam": True, "imu2": True}
        if not was_connected:
            self.logs = []
            self.append_log("ADAS module connected")
        # Sync selected vehicle down to simulation
        vehicle = VEHICLE_BY_ID.get(self.selected_vehicle_id, VEHICLE_BY_ID["nexon"])
        await self.send_to_module({
            "type": "command",
            "action": "select_vehicle",
            "vehicle": vehicle,
        })
        await self.broadcast_state(include_frames=True)

    async def on_module_disconnected(self, ws: Optional[web.WebSocketResponse] = None, reason: str = "closed") -> None:
        if ws is not None and self.module_ws is not None and ws is not self.module_ws:
            return
        if self._workflow_task and not self._workflow_task.done():
            self._workflow_task.cancel()
        old_ws = self.module_ws
        self.module_ws = None
        if old_ws is not None and not old_ws.closed and ws is None:
            try:
                await old_ws.close()
            except Exception:
                pass
        if self.module_connected:
            self.module_connected = False
            self.sensors = {"imu1": False, "cam": False, "imu2": False}
            self.frames_b64 = {"traditional": None, "smart": None, "oem": None}
            self.frames_bytes = {"traditional": None, "smart": None, "oem": None}
            self.append_log("ADAS module disconnected")
            print(f"[Backend] ADAS Module disconnected ({reason})", flush=True)
            await self.broadcast_state(include_frames=True)

    async def check_heartbeat_loop(self) -> None:
        while True:
            await asyncio.sleep(0.5)
            if self.module_connected and (time.monotonic() - self.last_heartbeat) > HEARTBEAT_TIMEOUT_SEC:
                await self.on_module_disconnected(reason="heartbeat timeout")

    async def handle_module_message(self, data: Dict[str, Any], ws: Optional[web.WebSocketResponse] = None) -> None:
        self.last_heartbeat = time.monotonic()
        if not self.module_connected and ws is not None:
            await self.on_module_connected(ws)

        msg_type = data.get("type", "telemetry")

        if msg_type == "heartbeat":
            return

        if msg_type == "hello":
            if data.get("module_info"):
                self.module_info.update(data["module_info"])
            await self.broadcast_state(include_frames=False)
            return

        if msg_type == "telemetry":
            if "sensors" in data and isinstance(data["sensors"], dict):
                for k in ("imu1", "cam", "imu2"):
                    if k in data["sensors"]:
                        self.sensors[k] = bool(data["sensors"][k])

            telemetry = data.get("telemetry", {})
            for k, v in telemetry.items():
                if isinstance(v, float) and not math.isfinite(v):
                    v = 0.0
                self.live_telemetry[k] = v

            # Keep captured cards live once past the initial scan reveal
            if self.flow_state in ("auto_correcting", "ready_to_calibrate", "calibrating", "complete_modal", "finished"):
                self._sync_cards_from_live()

            frames = data.get("frames")
            if isinstance(frames, dict):
                for feed_key in ("traditional", "smart", "oem"):
                    b64_val = frames.get(feed_key)
                    if b64_val:
                        self.frames_b64[feed_key] = b64_val
                        try:
                            self.frames_bytes[feed_key] = base64.b64decode(b64_val)
                        except Exception:
                            pass

            await self.broadcast_dashboard({
                "type": "tick",
                "module_connected": self.module_connected,
                "sensors": self.sensors,
                "live_telemetry": self.live_telemetry,
                "cards": self.cards,
                "frames": frames or {},
            })

    def _sync_cards_from_live(self) -> None:
        t = self.live_telemetry
        self.cards["imu1"] = {"pitch": float(t.get("imu1_pitch", 0.0)), "roll": float(t.get("imu1_roll", 0.0))}
        self.cards["imu2"] = {"pitch": float(t.get("imu2_pitch", 0.0)), "roll": float(t.get("imu2_roll", 0.0))}
        self.cards["mount"] = {"pitch": float(t.get("mount_pitch", 0.0)), "roll": float(t.get("mount_roll", 0.0))}
        self.cards["env"] = {"pitch": float(t.get("env_pitch", 0.0)), "roll": float(t.get("env_roll", 0.0))}

    async def handle_dashboard_command(self, data: Dict[str, Any]) -> Dict[str, Any]:
        action = data.get("action")

        if action == "select_vehicle":
            vid = data.get("vehicle_id", "nexon")
            if vid in VEHICLE_BY_ID:
                self.selected_vehicle_id = vid
                await self.send_to_module({
                    "type": "command",
                    "action": "select_vehicle",
                    "vehicle": VEHICLE_BY_ID[vid],
                })
                await self.broadcast_state(include_frames=False)
            return {"ok": True, "selected_vehicle": VEHICLE_BY_ID[self.selected_vehicle_id]}

        if action == "select_tab":
            tab = data.get("tab")
            if tab in ("traditional", "smart", "oem"):
                self.active_tab = tab
                await self.broadcast_state(include_frames=False)
            return {"ok": True, "active_tab": self.active_tab}

        if action == "tilt_delta":
            delta = float(data.get("delta_pitch", 0.0))
            await self.send_to_module({"type": "command", "action": "tilt_delta", "delta_pitch": delta})
            return {"ok": True}

        if action == "set_floor_tilt":
            pitch = float(data.get("pitch", 0.0))
            roll = data.get("roll")
            cmd: Dict[str, Any] = {"type": "command", "action": "set_floor_tilt", "pitch": pitch}
            if roll is not None:
                cmd["roll"] = float(roll)
            await self.send_to_module(cmd)
            return {"ok": True}

        if action == "reset_bay":
            if self._workflow_task and not self._workflow_task.done():
                self._workflow_task.cancel()
            self.flow_state = "ready"
            self.progress = 0
            self.concise_strip = "Ready to scan"
            self.cards = {"imu1": None, "imu2": None, "mount": None, "env": None}
            self.last_completed_session = None
            self.logs = []
            if self.module_connected:
                self.append_log("ADAS module connected")
            await self.send_to_module({"type": "command", "action": "set_compensation", "enabled": False})
            await self.send_to_module({"type": "command", "action": "reset_bay"})
            await self.broadcast_state(include_frames=False)
            return {"ok": True}

        if action == "start_scan":
            if not self.module_connected or not all(self.sensors.values()):
                return {"ok": False, "error": "ADAS module or sensors not ready"}
            if self._workflow_task and not self._workflow_task.done():
                self._workflow_task.cancel()
            self._workflow_task = asyncio.create_task(self._run_scan_and_autocorrect())
            return {"ok": True}

        if action == "start_calibration":
            if not self.module_connected or self.flow_state != "ready_to_calibrate":
                return {"ok": False, "error": "System not ready to calibrate"}
            if self._workflow_task and not self._workflow_task.done():
                self._workflow_task.cancel()
            self._workflow_task = asyncio.create_task(self._run_calibration())
            return {"ok": True}

        if action == "view_results":
            if self.flow_state == "complete_modal":
                self.flow_state = "finished"
                self.progress = 100
                self.concise_strip = "Calibration complete"
                await self.broadcast_state(include_frames=False)
            return {"ok": True}

        return {"ok": False, "error": f"Unknown action: {action}"}

    async def _run_scan_and_autocorrect(self) -> None:
        try:
            # Stage C: Scanning (compensation OFF so Traditional & base target reflect raw state)
            self.flow_state = "scanning"
            self.progress = 15
            self.concise_strip = "Ready to scan"
            self.cards = {"imu1": None, "imu2": None, "mount": None, "env": None}
            self.append_log("Scan started")
            await self.send_to_module({"type": "command", "action": "set_compensation", "enabled": False})
            await self.send_to_module({"type": "command", "action": "start_scan"})
            await self.broadcast_state(include_frames=False)

            await asyncio.sleep(0.75)
            t = self.live_telemetry
            self.cards["imu1"] = {"pitch": float(t.get("imu1_pitch", 0.0)), "roll": float(t.get("imu1_roll", 0.0))}
            self.cards["imu2"] = {"pitch": float(t.get("imu2_pitch", 0.0)), "roll": float(t.get("imu2_roll", 0.0))}
            self.progress = 45
            self.append_log("IMU 1 and IMU 2 tilt captured")
            await self.broadcast_state(include_frames=False)

            await asyncio.sleep(0.75)
            t = self.live_telemetry
            self.cards["mount"] = {"pitch": float(t.get("mount_pitch", 0.0)), "roll": float(t.get("mount_roll", 0.0))}
            self.progress = 72
            self.append_log("Camera mount error isolated")
            await self.broadcast_state(include_frames=False)

            await asyncio.sleep(0.85)
            t = self.live_telemetry
            self.cards["env"] = {"pitch": float(t.get("env_pitch", 0.0)), "roll": float(t.get("env_roll", 0.0))}
            self.progress = 100
            self.concise_strip = "Scan completed"
            self.append_log("Environmental error estimated")
            await self.broadcast_state(include_frames=False)

            # Stage D: Auto correct computes inverse homography preview without turning OEM calibration ON yet
            await asyncio.sleep(0.55)
            self.flow_state = "auto_correcting"
            self.active_tab = "smart"
            await self.send_to_module({"type": "command", "action": "auto_correct"})
            await self.broadcast_state(include_frames=False)

            await asyncio.sleep(1.3)
            self.append_log("Warp computed")
            self.concise_strip = "Correction done"
            await self.broadcast_state(include_frames=False)

            await asyncio.sleep(0.45)
            self.flow_state = "ready_to_calibrate"
            self.progress = 0
            self.concise_strip = "Start calibration to capture OEM reference"
            await self.broadcast_state(include_frames=False)
        except asyncio.CancelledError:
            pass

    async def _run_calibration(self) -> None:
        try:
            self._calib_start_ts = time.monotonic()
            self.flow_state = "calibrating"
            self.active_tab = "oem"
            self.progress = 8
            self.concise_strip = "Start calibration to capture OEM reference"
            self.append_log("Calibration started")
            await self.send_to_module({"type": "command", "action": "set_compensation", "enabled": True})
            await self.send_to_module({"type": "command", "action": "start_calibration"})
            await self.broadcast_state(include_frames=False)

            for pct in (22, 38, 54, 71, 88, 100):
                await asyncio.sleep(0.55)
                self.progress = pct
                self._sync_cards_from_live()
                await self.broadcast_state(include_frames=False)

            duration_sec = max(4, int(round(time.monotonic() - self._calib_start_ts)))
            self.append_log("Calibration complete")
            self._sync_cards_from_live()

            now = datetime.now()
            t = self.live_telemetry
            session_record = create_session(
                {
                    "vehicle_id": self.selected_vehicle_id,
                    "module_id": self.module_info.get("module_id"),
                    "hardware": self.module_info.get("hardware"),
                    "software_version": self.module_info.get("software_version"),
                    "imu1_pitch": t.get("imu1_pitch", 0.0),
                    "imu1_roll": t.get("imu1_roll", 0.0),
                    "imu2_pitch": t.get("imu2_pitch", 0.0),
                    "imu2_roll": t.get("imu2_roll", 0.0),
                    "mount_err_pitch": t.get("mount_pitch", 0.0),
                    "mount_err_roll": t.get("mount_roll", 0.0),
                    "env_err_pitch": t.get("env_pitch", 0.0),
                    "env_err_roll": t.get("env_roll", 0.0),
                    "residual_pitch": t.get("residual_pitch", 0.0),
                    "residual_roll": t.get("residual_roll", 0.0),
                    "duration_sec": duration_sec,
                    "status": "PASS",
                    "completed_at": now.strftime("%Y-%m-%d %H:%M"),
                    "completed_time": now.strftime("%H:%M:%S"),
                    "logs": list(self.logs),
                }
            )
            self.last_completed_session = session_record
            self.flow_state = "complete_modal"
            await self.broadcast_state(include_frames=False)
        except asyncio.CancelledError:
            pass
