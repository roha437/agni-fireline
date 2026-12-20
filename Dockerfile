FROM node:22-bookworm-slim AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci --include=dev
COPY frontend/ ./
RUN VITE_API_BASE_URL=/ VITE_DEMO_MODE=true npm run build

FROM python:3.12-slim-bookworm
WORKDIR /app
ENV OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
COPY backend/requirements.txt /tmp/local-requirements.txt
RUN grep -E '^(fastapi|pydantic|uvicorn|scikit-learn|joblib|numpy|pandas|scipy|threadpoolctl)==' /tmp/local-requirements.txt > /tmp/web.txt && pip install --no-cache-dir -r /tmp/web.txt
COPY backend/ backend/
COPY reports/experiment-d901a3711c7f45f89729a06efea89a7e.json reports/
COPY --from=web /web/dist frontend/dist
RUN mkdir -p models/runs && chown 10001:10001 models/runs
USER 10001:10001
CMD ["sh","-c","exec python -m uvicorn backend.public_demo:app --host 0.0.0.0 --port ${PORT:-10000} --workers 1 --limit-concurrency 24"]
