"""
KnightAngle Calibration Session & Report Persistence (SQLite).
Auto-seeds initial sample sessions if empty so Previous Calibrations works out of the box.
"""

import json
import os
import sqlite3
import threading
from datetime import datetime
from typing import Any, Dict, List, Optional

from .config import DB_PATH, MODULE_DEFAULT_INFO, VEHICLE_BY_ID, WORKSHOP_DEFAULTS

_DB_LOCK = threading.Lock()


def _get_conn(db_path: str = DB_PATH) -> sqlite3.Connection:
    parent = os.path.dirname(db_path)
    if parent:
        os.makedirs(parent, exist_ok=True)
    conn = sqlite3.connect(db_path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db(db_path: str = DB_PATH) -> None:
    with _DB_LOCK:
        conn = _get_conn(db_path)
        try:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS sessions (
                    id TEXT PRIMARY KEY,
                    seq_num INTEGER NOT NULL,
                    vehicle_id TEXT NOT NULL,
                    vehicle_name TEXT NOT NULL,
                    make TEXT NOT NULL,
                    model TEXT NOT NULL,
                    year INTEGER NOT NULL,
                    camera_type TEXT NOT NULL,
                    vin TEXT NOT NULL,
                    reg_no TEXT NOT NULL,
                    workshop_name TEXT NOT NULL,
                    bay TEXT NOT NULL,
                    technician TEXT NOT NULL,
                    supervisor TEXT NOT NULL,
                    module_id TEXT NOT NULL,
                    hardware TEXT NOT NULL,
                    software_version TEXT NOT NULL,
                    target_distance_m REAL NOT NULL,
                    pitch_tolerance_deg REAL NOT NULL,
                    imu1_pitch REAL NOT NULL,
                    imu1_roll REAL NOT NULL,
                    imu2_pitch REAL NOT NULL,
                    imu2_roll REAL NOT NULL,
                    mount_err_pitch REAL NOT NULL,
                    mount_err_roll REAL NOT NULL,
                    env_err_pitch REAL NOT NULL,
                    env_err_roll REAL NOT NULL,
                    residual_pitch REAL NOT NULL,
                    residual_roll REAL NOT NULL,
                    duration_sec INTEGER NOT NULL,
                    status TEXT NOT NULL,
                    completed_at TEXT NOT NULL,
                    completed_time TEXT NOT NULL,
                    logs_json TEXT NOT NULL
                )
                """
            )
            conn.commit()
            cur = conn.execute("SELECT COUNT(*) AS cnt FROM sessions")
            if cur.fetchone()["cnt"] == 0:
                _seed_sample_sessions(conn)
        finally:
            conn.close()


def _seed_sample_sessions(conn: sqlite3.Connection) -> None:
    samples = [
        {
            "id": "#KA-0942",
            "seq_num": 942,
            "vehicle_id": "nexon",
            "imu1": (1.02, -0.11),
            "imu2": (0.98, -0.13),
            "mount": (0.04, 0.01),
            "env": (1.00, -0.12),
            "duration_sec": 48,
            "completed_at": "2026-12-05 09:04",
            "completed_time": "09:04:18",
            "vin": "MAT627149RKA09421",
            "reg_no": "MH 12 KA 4821",
            "logs": [
                "09:02:11 ADAS module connected",
                "09:03:02 Scan started",
                "09:03:05 IMU 1 and IMU 2 tilt captured",
                "09:03:07 Camera mount error isolated",
                "09:03:12 Environmental error estimated",
                "09:03:14 Warp computed",
                "09:03:30 Calibration started",
                "09:04:18 Calibration complete",
            ],
        },
        {
            "id": "#KA-0941",
            "seq_num": 941,
            "vehicle_id": "xuv700",
            "imu1": (1.45, 0.22),
            "imu2": (2.92, -0.58),
            "mount": (1.47, -0.80),
            "env": (1.44, 0.21),
            "duration_sec": 52,
            "completed_at": "2026-12-04 17:22",
            "completed_time": "17:22:41",
            "vin": "MA1YU2WJUP6A77102",
            "reg_no": "KA 03 MX 7004",
            "logs": [
                "17:20:55 ADAS module connected",
                "17:21:18 Scan started",
                "17:21:21 IMU 1 and IMU 2 tilt captured",
                "17:21:24 Camera mount error isolated",
                "17:21:29 Environmental error estimated",
                "17:21:31 Warp computed",
                "17:21:49 Calibration started",
                "17:22:41 Calibration complete",
            ],
        },
        {
            "id": "#KA-0940",
            "seq_num": 940,
            "vehicle_id": "creta",
            "imu1": (-0.85, 0.14),
            "imu2": (0.65, -0.66),
            "mount": (1.50, -0.80),
            "env": (-0.84, 0.13),
            "duration_sec": 45,
            "completed_at": "2026-12-04 14:10",
            "completed_time": "14:10:09",
            "vin": "MALPC813MRM612890",
            "reg_no": "DL 08 HC 9102",
            "logs": [
                "14:08:40 ADAS module connected",
                "14:09:01 Scan started",
                "14:09:04 IMU 1 and IMU 2 tilt captured",
                "14:09:06 Camera mount error isolated",
                "14:09:11 Environmental error estimated",
                "14:09:13 Warp computed",
                "14:09:24 Calibration started",
                "14:10:09 Calibration complete",
            ],
        },
        {
            "id": "#KA-0939",
            "seq_num": 939,
            "vehicle_id": "hector",
            "imu1": (2.10, -0.35),
            "imu2": (3.58, -1.14),
            "mount": (1.48, -0.79),
            "env": (2.08, -0.34),
            "duration_sec": 50,
            "completed_at": "2026-12-03 11:45",
            "completed_time": "11:45:33",
            "vin": "MZ7AD1243PH009382",
            "reg_no": "GJ 01 MG 3318",
            "logs": [
                "11:43:52 ADAS module connected",
                "11:44:12 Scan started",
                "11:44:15 IMU 1 and IMU 2 tilt captured",
                "11:44:17 Camera mount error isolated",
                "11:44:22 Environmental error estimated",
                "11:44:24 Warp computed",
                "11:44:43 Calibration started",
                "11:45:33 Calibration complete",
            ],
        },
    ]

    for s in samples:
        v = VEHICLE_BY_ID[s["vehicle_id"]]
        conn.execute(
            """
            INSERT INTO sessions (
                id, seq_num, vehicle_id, vehicle_name, make, model, year, camera_type,
                vin, reg_no, workshop_name, bay, technician, supervisor,
                module_id, hardware, software_version, target_distance_m, pitch_tolerance_deg,
                imu1_pitch, imu1_roll, imu2_pitch, imu2_roll,
                mount_err_pitch, mount_err_roll, env_err_pitch, env_err_roll,
                residual_pitch, residual_roll, duration_sec, status,
                completed_at, completed_time, logs_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                s["id"],
                s["seq_num"],
                v["id"],
                v["name"],
                v["make"],
                v["model"],
                v["year"],
                v["camera_type"],
                s["vin"],
                s["reg_no"],
                WORKSHOP_DEFAULTS["workshop_name"],
                WORKSHOP_DEFAULTS["bay"],
                WORKSHOP_DEFAULTS["technician"],
                WORKSHOP_DEFAULTS["supervisor"],
                MODULE_DEFAULT_INFO["module_id"],
                MODULE_DEFAULT_INFO["hardware"],
                MODULE_DEFAULT_INFO["software_version"],
                v["target_distance_m"],
                v["pitch_tolerance_deg"],
                s["imu1"][0],
                s["imu1"][1],
                s["imu2"][0],
                s["imu2"][1],
                s["mount"][0],
                s["mount"][1],
                s["env"][0],
                s["env"][1],
                0.02,
                0.01,
                s["duration_sec"],
                "PASS",
                s["completed_at"],
                s["completed_time"],
                json.dumps(s["logs"]),
            ),
        )
    conn.commit()


def _row_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    d["logs"] = json.loads(d.pop("logs_json", "[]"))
    return d


def list_sessions(limit: int = 50, db_path: str = DB_PATH) -> List[Dict[str, Any]]:
    with _DB_LOCK:
        conn = _get_conn(db_path)
        try:
            rows = conn.execute(
                "SELECT * FROM sessions ORDER BY seq_num DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [_row_to_dict(r) for r in rows]
        finally:
            conn.close()


def get_session(session_id: str, db_path: str = DB_PATH) -> Optional[Dict[str, Any]]:
    norm = session_id if session_id.startswith("#") else f"#{session_id}"
    with _DB_LOCK:
        conn = _get_conn(db_path)
        try:
            row = conn.execute("SELECT * FROM sessions WHERE id = ?", (norm,)).fetchone()
            return _row_to_dict(row) if row else None
        finally:
            conn.close()


def create_session(payload: Dict[str, Any], db_path: str = DB_PATH) -> Dict[str, Any]:
    with _DB_LOCK:
        conn = _get_conn(db_path)
        try:
            row = conn.execute("SELECT COALESCE(MAX(seq_num), 942) AS max_seq FROM sessions").fetchone()
            next_seq = int(row["max_seq"]) + 1
            session_id = f"#KA-{next_seq:04d}"

            v = VEHICLE_BY_ID.get(payload.get("vehicle_id", "nexon"), VEHICLE_BY_ID["nexon"])
            now = datetime.now()
            completed_at = payload.get("completed_at") or now.strftime("%Y-%m-%d %H:%M")
            completed_time = payload.get("completed_time") or now.strftime("%H:%M:%S")

            record = {
                "id": session_id,
                "seq_num": next_seq,
                "vehicle_id": v["id"],
                "vehicle_name": v["name"],
                "make": v["make"],
                "model": v["model"],
                "year": v["year"],
                "camera_type": v["camera_type"],
                "vin": payload.get("vin") or v["default_vin"],
                "reg_no": payload.get("reg_no") or v["default_reg"],
                "workshop_name": payload.get("workshop_name") or WORKSHOP_DEFAULTS["workshop_name"],
                "bay": payload.get("bay") or WORKSHOP_DEFAULTS["bay"],
                "technician": payload.get("technician") or WORKSHOP_DEFAULTS["technician"],
                "supervisor": payload.get("supervisor") or WORKSHOP_DEFAULTS["supervisor"],
                "module_id": payload.get("module_id") or MODULE_DEFAULT_INFO["module_id"],
                "hardware": payload.get("hardware") or MODULE_DEFAULT_INFO["hardware"],
                "software_version": payload.get("software_version") or MODULE_DEFAULT_INFO["software_version"],
                "target_distance_m": v["target_distance_m"],
                "pitch_tolerance_deg": v["pitch_tolerance_deg"],
                "imu1_pitch": round(float(payload.get("imu1_pitch", 0.0)), 2),
                "imu1_roll": round(float(payload.get("imu1_roll", 0.0)), 2),
                "imu2_pitch": round(float(payload.get("imu2_pitch", 0.0)), 2),
                "imu2_roll": round(float(payload.get("imu2_roll", 0.0)), 2),
                "mount_err_pitch": round(float(payload.get("mount_err_pitch", 0.0)), 2),
                "mount_err_roll": round(float(payload.get("mount_err_roll", 0.0)), 2),
                "env_err_pitch": round(float(payload.get("env_err_pitch", 0.0)), 2),
                "env_err_roll": round(float(payload.get("env_err_roll", 0.0)), 2),
                "residual_pitch": round(float(payload.get("residual_pitch", 0.02)), 2),
                "residual_roll": round(float(payload.get("residual_roll", 0.01)), 2),
                "duration_sec": int(payload.get("duration_sec", 48)),
                "status": payload.get("status", "PASS"),
                "completed_at": completed_at,
                "completed_time": completed_time,
                "logs": payload.get("logs", []),
            }

            conn.execute(
                """
                INSERT INTO sessions (
                    id, seq_num, vehicle_id, vehicle_name, make, model, year, camera_type,
                    vin, reg_no, workshop_name, bay, technician, supervisor,
                    module_id, hardware, software_version, target_distance_m, pitch_tolerance_deg,
                    imu1_pitch, imu1_roll, imu2_pitch, imu2_roll,
                    mount_err_pitch, mount_err_roll, env_err_pitch, env_err_roll,
                    residual_pitch, residual_roll, duration_sec, status,
                    completed_at, completed_time, logs_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    record["id"],
                    record["seq_num"],
                    record["vehicle_id"],
                    record["vehicle_name"],
                    record["make"],
                    record["model"],
                    record["year"],
                    record["camera_type"],
                    record["vin"],
                    record["reg_no"],
                    record["workshop_name"],
                    record["bay"],
                    record["technician"],
                    record["supervisor"],
                    record["module_id"],
                    record["hardware"],
                    record["software_version"],
                    record["target_distance_m"],
                    record["pitch_tolerance_deg"],
                    record["imu1_pitch"],
                    record["imu1_roll"],
                    record["imu2_pitch"],
                    record["imu2_roll"],
                    record["mount_err_pitch"],
                    record["mount_err_roll"],
                    record["env_err_pitch"],
                    record["env_err_roll"],
                    record["residual_pitch"],
                    record["residual_roll"],
                    record["duration_sec"],
                    record["status"],
                    record["completed_at"],
                    record["completed_time"],
                    json.dumps(record["logs"]),
                ),
            )
            conn.commit()
            return record
        finally:
            conn.close()


def update_session(session_id: str, updates: Dict[str, Any], db_path: str = DB_PATH) -> Optional[Dict[str, Any]]:
    allowed = {"vin", "reg_no", "workshop_name", "bay", "technician", "supervisor"}
    filtered = {k: str(v).strip() for k, v in updates.items() if k in allowed and v is not None}
    if not filtered:
        return get_session(session_id, db_path)

    norm = session_id if session_id.startswith("#") else f"#{session_id}"
    set_clause = ", ".join(f"{k} = ?" for k in filtered)
    values = list(filtered.values()) + [norm]

    with _DB_LOCK:
        conn = _get_conn(db_path)
        try:
            conn.execute(f"UPDATE sessions SET {set_clause} WHERE id = ?", values)
            conn.commit()
            row = conn.execute("SELECT * FROM sessions WHERE id = ?", (norm,)).fetchone()
            return _row_to_dict(row) if row else None
        finally:
            conn.close()
