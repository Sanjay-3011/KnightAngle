FROM python:3.10-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    KNIGHTANGLE_HOST=0.0.0.0 \
    KNIGHTANGLE_PORT=8000 \
    KNIGHTANGLE_DB_PATH=/app/dashboard/data/knightangle.db

RUN pip install --no-cache-dir aiohttp>=3.9.0

COPY dashboard/__init__.py ./dashboard/__init__.py
COPY dashboard/backend/ ./dashboard/backend/
COPY dashboard/frontend/ ./dashboard/frontend/

RUN mkdir -p /app/dashboard/data

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=3)"

CMD ["python3", "-m", "dashboard.backend.server"]
