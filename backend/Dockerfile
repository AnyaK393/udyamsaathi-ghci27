# Ankur backend container (FastAPI + SQLite + Tesseract OCR + WeasyPrint PDF)
FROM python:3.11-slim-bookworm

ENV APP_ENV=demo \
    DEMO_SYNTHETIC_ONLY=true \
    ALLOW_REAL_ID_UPLOADS=false \
    ALLOW_PAID_API=false \
    HOST=0.0.0.0 \
    PORT=8000 \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# Install Tesseract (eng + hin + mar), WeasyPrint native libs, and English/Devanagari fonts.
RUN apt-get update && apt-get install -y --no-install-recommends \
    tesseract-ocr \
    tesseract-ocr-eng \
    tesseract-ocr-hin \
    tesseract-ocr-mar \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libpangoft2-1.0-0 \
    libgdk-pixbuf-2.0-0 \
    libharfbuzz0b \
    libffi8 \
    shared-mime-info \
    fonts-dejavu-core \
    fonts-noto-core \
    fontconfig \
    && fc-cache -f \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app/backend

COPY requirements.lock ./
RUN pip install --no-cache-dir -r requirements.lock

COPY app ./app
COPY knowledge ./knowledge
COPY templates ./templates
COPY start.py ./

RUN groupadd --gid 10001 appuser \
    && useradd --uid 10001 --gid appuser --shell /usr/sbin/nologin --create-home appuser \
    && mkdir -p /data /app/backend/.local \
    && chown -R appuser:appuser /data /app/backend

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import os, urllib.request; port=os.getenv('PORT','8000'); r=urllib.request.urlopen(f'http://127.0.0.1:{port}/health', timeout=4); assert r.status==200"

CMD ["python", "start.py"]
