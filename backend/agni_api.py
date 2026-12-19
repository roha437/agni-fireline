"""Local connection check for the AGNI dashboard. Simulation remains in demo mode."""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="AGNI connection check", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:3000", "http://localhost:3000"],
    allow_methods=["GET"],
    allow_headers=["Content-Type"],
)

@app.get("/api/health")
def health():
    return {"status": "health check only", "version": app.version,
            "simulationAvailable": False, "trainingAvailable": False}
