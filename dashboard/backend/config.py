"""
KnightAngle Backend Configuration & Vehicle Specifications.
All settings can be overridden via environment variables for AWS deployment.
"""

import os

HOST = os.getenv("KNIGHTANGLE_HOST", "0.0.0.0")
PORT = int(os.getenv("KNIGHTANGLE_PORT", "8000"))
DB_PATH = os.getenv(
    "KNIGHTANGLE_DB_PATH",
    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "knightangle.db"),
)
MODULE_TOKEN = os.getenv("KNIGHTANGLE_MODULE_TOKEN", "")
CORS_ORIGIN = os.getenv("KNIGHTANGLE_CORS_ORIGIN", "*")
HEARTBEAT_TIMEOUT_SEC = float(os.getenv("KNIGHTANGLE_HEARTBEAT_TIMEOUT", "8.0"))

MODULE_DEFAULT_INFO = {
    "module_id": os.getenv("KNIGHTANGLE_MODULE_ID", "KA-MOD-5504"),
    "hardware": "Raspberry Pi 5",
    "sample_rate_hz": 100,
    "software_version": "KnightAngle OS v2.4.1",
}

WORKSHOP_DEFAULTS = {
    "workshop_name": os.getenv("KNIGHTANGLE_WORKSHOP_NAME", "Apex ADAS Bay"),
    "bay": os.getenv("KNIGHTANGLE_BAY", "Bay 04"),
    "technician": os.getenv("KNIGHTANGLE_TECHNICIAN", "R. Kulkarni"),
    "supervisor": os.getenv("KNIGHTANGLE_SUPERVISOR", "A. Deshmukh"),
}

VEHICLES = [
    {
        "id": "nexon",
        "make": "Tata",
        "model": "Nexon",
        "year": 2024,
        "name": "Tata Nexon (2024)",
        "camera_type": "Front ADAS Camera",
        "target_distance_m": 1.50,
        "pitch_tolerance_deg": 0.15,
        "default_vin": "MAT627149RKA09431",
        "default_reg": "MH 12 KA 4821",
    },
    {
        "id": "harrier",
        "make": "Tata",
        "model": "Harrier",
        "year": 2023,
        "name": "Tata Harrier (2023)",
        "camera_type": "Front ADAS Camera",
        "target_distance_m": 1.65,
        "pitch_tolerance_deg": 0.15,
        "default_vin": "MAT631108PKA04119",
        "default_reg": "MH 14 TH 2023",
    },
    {
        "id": "xuv700",
        "make": "Mahindra",
        "model": "XUV700",
        "year": 2023,
        "name": "Mahindra XUV700 (2023)",
        "camera_type": "Front ADAS Camera",
        "target_distance_m": 1.80,
        "pitch_tolerance_deg": 0.10,
        "default_vin": "MA1YU2WJUP6A77102",
        "default_reg": "KA 03 MX 7004",
    },
    {
        "id": "creta",
        "make": "Hyundai",
        "model": "Creta",
        "year": 2024,
        "name": "Hyundai Creta (2024)",
        "camera_type": "Front ADAS Camera",
        "target_distance_m": 1.60,
        "pitch_tolerance_deg": 0.12,
        "default_vin": "MALPC813MRM612890",
        "default_reg": "DL 08 HC 9102",
    },
    {
        "id": "hector",
        "make": "MG",
        "model": "Hector",
        "year": 2023,
        "name": "MG Hector (2023)",
        "camera_type": "Front ADAS Camera",
        "target_distance_m": 1.75,
        "pitch_tolerance_deg": 0.15,
        "default_vin": "MZ7AD1243PH009382",
        "default_reg": "GJ 01 MG 3318",
    },
]

VEHICLE_BY_ID = {v["id"]: v for v in VEHICLES}
