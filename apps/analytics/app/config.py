import os
from functools import lru_cache
from pydantic import BaseModel, Field


class Settings(BaseModel):
    port: int = Field(default_factory=lambda: int(os.getenv("ANALYTICS_PORT", "8000")))
    environment: str = Field(default_factory=lambda: os.getenv("ENVIRONMENT", "development"))
    default_timezone: str = Field(default_factory=lambda: os.getenv("DEFAULT_TIMEZONE", "Asia/Kolkata"))
    internal_service_token: str = Field(default_factory=lambda: os.getenv("INTERNAL_SERVICE_TOKEN", ""))
    max_records_per_request: int = 20000


@lru_cache
def get_settings() -> Settings:
    return Settings()
