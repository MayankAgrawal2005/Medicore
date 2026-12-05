import hmac
from fastapi import Header, HTTPException, status
from app.config import get_settings


def verify_internal_token(
    x_internal_service_token: str | None = Header(default=None),
) -> None:
    settings = get_settings()
    expected = settings.internal_service_token
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Internal service authentication is not configured",
        )
    if not x_internal_service_token or not hmac.compare_digest(
        x_internal_service_token, expected
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing internal service token",
        )
