# KnightAngle AWS & Vercel Deployment Guide

## Architecture Overview

KnightAngle separates the **Technician Dashboard** (`dashboard/`) from the **Simulation / ADAS Hardware Module** (`main.py`):

1. **Dashboard Backend (`dashboard/backend/server.py`)**:
   - Serves the mobile Technician Dashboard (`/`), REST APIs (`/api/*`), and WebSockets (`/ws/dashboard`, `/ws/module`).
   - Persists calibration reports in SQLite (`dashboard/data/knightangle.db`).
   - Exposes `GET /api/health` for AWS Application Load Balancer (ALB) / ECS / App Runner health checks.
   - Until the simulation or Raspberry Pi 5 connects on `/ws/module`, the dashboard reports `ADAS module not connected`.

2. **Dashboard Frontend (`dashboard/frontend/`)**:
   - Deployed automatically to **Vercel** via `vercel.json` at the repo root, or served directly by `dashboard/backend/server.py`.

3. **Simulation / Raspberry Pi 5 Uplink (`main.py` + `dashboard/backend/sim_uplink.py`)**:
   - Connects outbound over WebSocket (`ws://` locally, `wss://` on AWS) to `/ws/module`.
   - Streams live IMU 1, IMU 2, isolated B1, Environmental error (A), and all 3 visual feeds (`Traditional bay`, `Smart target`, `OEM ADAS feed`).
   - Receives live commands from the dashboard (`select_vehicle`, `tilt_delta`, `start_scan`, `auto_correct`, `start_calibration`).

---

## Running Locally

### 1. Start the Dashboard Backend
```bash
python3 -m dashboard.backend.server
```
Open `http://localhost:8000` in your browser (or your Vercel URL on the same machine).  
At this point, the dashboard displays **`ADAS module not connected`** and **`Open Calibration Bay`** is disabled.

### 2. Start the Simulation (connects within 1 second)
With CoppeliaSim running (`Final_Environment.ttt`):
```bash
python3 main.py
```
Or without CoppeliaSim (pure OpenCV optical & Dual-IMU physics mode):
```bash
python3 main.py --synthetic
```
For headless terminals:
```bash
python3 main.py --synthetic --no-gui
```

---

## Deploying the Dashboard Backend to AWS

### Option A: AWS ECS (Fargate) or EC2 with Docker
1. From the repo root, build the container using `dashboard/deploy/Dockerfile`:
   ```bash
   docker build -f dashboard/deploy/Dockerfile -t knightangle-dashboard .
   ```
   Or run with Docker Compose:
   ```bash
   docker compose -f dashboard/deploy/docker-compose.yml up -d
   ```
2. Configure environment variables on the AWS task/instance:
   - `KNIGHTANGLE_PORT=8000`
   - `KNIGHTANGLE_DB_PATH=/app/dashboard/data/knightangle.db` (attach an EFS/EBS volume to persist calibration reports)
   - `KNIGHTANGLE_MODULE_TOKEN=<strong-random-secret>` (authenticates your workshop Raspberry Pi 5 or local simulation)
3. Place an **AWS Application Load Balancer (ALB)** in front of port `8000` with HTTPS (`443`) termination:
   - Health check path: `/api/health`
   - WebSockets work automatically through ALB over `wss://`.
   - Set ALB idle timeout >= `60s` (keepalive heartbeats run every `15-20s`).

### Option B: Connect Local Simulation / Raspberry Pi 5 to AWS
Once the backend is live at `https://adas.yourdomain.com`:
```bash
export KNIGHTANGLE_MODULE_TOKEN="<strong-random-secret>"
python3 main.py --backend wss://adas.yourdomain.com/ws/module
```
(Or with `--synthetic` if testing without CoppeliaSim.)
The dashboard transitions to **`ADAS module connected`** within 1 second and streams all 3 live simulation feeds over `wss://`.
