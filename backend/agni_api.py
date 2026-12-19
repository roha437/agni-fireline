"""Local AGNI data and training API. Run one worker on loopback."""
from datetime import datetime, timezone
from shutil import which
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

if not __package__:  # Allow uvicorn agni_api:app from backend/
    import sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.api import data_routes, ml_routes
from backend.data.schemas import ROOT

app = FastAPI(title="AGNI", version="0.2.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:3000", "http://localhost:3000"],
    allow_methods=["GET","POST"],
    allow_headers=["Content-Type"],
)
app.include_router(data_routes.router)
app.include_router(ml_routes.router)


@app.exception_handler(RequestValidationError)
@app.exception_handler(ValueError)
@app.exception_handler(HTTPException)
@app.exception_handler(Exception)
async def error(request,exc):
    status = exc.status_code if isinstance(exc,HTTPException) else (
        422 if isinstance(exc,(ValueError,RequestValidationError)) else 500)
    message = str(exc) if status < 500 else "Processing failed. Check the server log."
    return JSONResponse(dict(code=f"AGNI_{status}",message=message,
                             timestamp=datetime.now(timezone.utc).isoformat()),status_code=status)


@app.get("/api/health")
def health():
    ready = bool(which("node") and (ROOT/"frontend/node_modules/esbuild").is_dir())
    return dict(status="ok",version=app.version,engine="fastapi-python",simulationAvailable=False,
                trainingAvailable=ready,dataAvailable=True,initialIgnition="awaiting suitable data")
