import uuid
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.routers.analytics import router as analytics_router

app = FastAPI(
    title="MediCore Clinical Analytics Service",
    version="0.1.0",
    description="Educational synthetic operational analytics service (no clinical diagnoses).",
)


@app.middleware("http")
async def request_id_middleware(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
    response = await call_next(request)
    response.headers["X-Request-Id"] = request_id
    return response


@app.exception_handler(Exception)
async def safe_exception_handler(_request: Request, _exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal analytics processing error"},
    )


@app.get("/health")
def health():
    return {"status": "ok", "service": "medicore-analytics"}


@app.get("/ready")
def ready():
    settings = get_settings()
    if not settings.internal_service_token:
        return JSONResponse(
            status_code=503,
            content={"status": "not_ready", "reason": "internal_token_missing"},
        )
    return {"status": "ready", "service": "medicore-analytics"}


app.include_router(analytics_router)
