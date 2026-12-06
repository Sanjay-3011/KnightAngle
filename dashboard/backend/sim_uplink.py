"""
KnightAngle Simulation / Edge Hardware WebSocket Uplink Client.
Streams live telemetry and the 3 visual feeds (Traditional bay, Smart target, OEM ADAS feed)
from main.py (or Raspberry Pi 5 edge unit) to the KnightAngle Dashboard Backend.
"""

import asyncio
import base64
import json
import os
import queue
import threading
import time
from typing import Any, Dict, List, Optional

import aiohttp
import cv2
import numpy as np


def _encode_jpeg_b64(frame: Optional[np.ndarray], max_width: int = 480, quality: int = 72) -> Optional[str]:
    if frame is None or frame.size == 0:
        return None
    h, w = frame.shape[:2]
    if w > max_width:
        scale = max_width / float(w)
        frame = cv2.resize(frame, (max_width, max(1, int(h * scale))), interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    if not ok:
        return None
    return base64.b64encode(buf.tobytes()).decode("ascii")


class SimUplinkClient:
    """Thread-safe background WebSocket uplink to the KnightAngle backend."""

    def __init__(
        self,
        backend_url: Optional[str] = None,
        token: Optional[str] = None,
        module_info: Optional[Dict[str, Any]] = None,
        frame_fps: float = 12.0,
    ) -> None:
        self.backend_url = backend_url or os.getenv("KNIGHTANGLE_BACKEND_URL", "ws://localhost:8000/ws/module")
        self.token = token if token is not None else os.getenv("KNIGHTANGLE_MODULE_TOKEN", "")
        self.module_info = module_info or {
            "module_id": os.getenv("KNIGHTANGLE_MODULE_ID", "KA-MOD-5504"),
            "hardware": "Raspberry Pi 5",
            "sample_rate_hz": 100,
            "software_version": "KnightAngle OS v2.4.1",
        }
        self._frame_interval = 1.0 / max(1.0, frame_fps)
        self._last_frame_ts = 0.0

        self._outbound: "queue.Queue[Dict[str, Any]]" = queue.Queue(maxsize=4)
        self._inbound: "queue.Queue[Dict[str, Any]]" = queue.Queue()
        self._stop_event = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self.connected = False

    def start(self) -> None:
        if self._thread is not None and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(target=self._run_thread, daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread is not None:
            self._thread.join(timeout=2.0)

    def pop_commands(self) -> List[Dict[str, Any]]:
        cmds: List[Dict[str, Any]] = []
        while True:
            try:
                cmds.append(self._inbound.get_nowait())
            except queue.Empty:
                break
        return cmds

    def publish(
        self,
        uncomp_frame: Optional[np.ndarray],
        warped_target: Optional[np.ndarray],
        calib_frame: Optional[np.ndarray],
        telemetry: Dict[str, Any],
        sensors: Optional[Dict[str, bool]] = None,
    ) -> None:
        now = time.monotonic()
        include_frames = (now - self._last_frame_ts) >= self._frame_interval
        item: Dict[str, Any] = {
            "telemetry": telemetry,
            "sensors": sensors or {"imu1": True, "cam": True, "imu2": True},
        }
        if include_frames:
            self._last_frame_ts = now
            # Copy small buffers only when frame slot opens; JPEG encode runs on background thread
            item["raw_frames"] = (
                uncomp_frame.copy() if uncomp_frame is not None else None,
                warped_target.copy() if warped_target is not None else None,
                calib_frame.copy() if calib_frame is not None else None,
            )

        if self._outbound.full():
            try:
                self._outbound.get_nowait()
            except queue.Empty:
                pass
        try:
            self._outbound.put_nowait(item)
        except queue.Full:
            pass

    def _run_thread(self) -> None:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        try:
            loop.run_until_complete(self._async_loop())
        finally:
            loop.close()

    async def _async_loop(self) -> None:
        headers = {}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"

        while not self._stop_event.is_set():
            try:
                async with aiohttp.ClientSession() as session:
                    async with session.ws_connect(
                        self.backend_url,
                        headers=headers,
                        heartbeat=10.0,
                        max_msg_size=16 * 1024 * 1024,
                    ) as ws:
                        self.connected = True
                        print(f"[SimUplink] Connected to dashboard backend: {self.backend_url}", flush=True)
                        await ws.send_json({"type": "hello", "module_info": self.module_info})

                        async def reader() -> None:
                            async for msg in ws:
                                if msg.type == aiohttp.WSMsgType.TEXT:
                                    try:
                                        data = json.loads(msg.data)
                                        if data.get("type") == "command":
                                            self._inbound.put(data)
                                    except Exception:
                                        pass
                                elif msg.type in (aiohttp.WSMsgType.CLOSE, aiohttp.WSMsgType.ERROR):
                                    break

                        async def writer() -> None:
                            last_sent = time.monotonic()
                            while not self._stop_event.is_set() and not ws.closed:
                                try:
                                    item = self._outbound.get_nowait()
                                    payload: Dict[str, Any] = {
                                        "type": "telemetry",
                                        "telemetry": item["telemetry"],
                                        "sensors": item["sensors"],
                                    }
                                    raw_frames = item.get("raw_frames")
                                    if raw_frames is not None:
                                        u_f, s_f, o_f = raw_frames
                                        payload["frames"] = {
                                            "traditional": _encode_jpeg_b64(u_f),
                                            "smart": _encode_jpeg_b64(s_f),
                                            "oem": _encode_jpeg_b64(o_f),
                                        }
                                    await ws.send_json(payload)
                                    last_sent = time.monotonic()
                                except queue.Empty:
                                    if (time.monotonic() - last_sent) >= 1.5:
                                        await ws.send_json({"type": "heartbeat"})
                                        last_sent = time.monotonic()
                                    await asyncio.sleep(0.02)

                        read_task = asyncio.create_task(reader())
                        write_task = asyncio.create_task(writer())
                        done, pending = await asyncio.wait(
                            [read_task, write_task],
                            return_when=asyncio.FIRST_COMPLETED,
                        )
                        for p in pending:
                            p.cancel()
            except Exception:
                pass
            finally:
                self.connected = False

            if not self._stop_event.is_set():
                await asyncio.sleep(1.0)
