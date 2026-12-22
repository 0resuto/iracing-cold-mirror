import os
from typing import Literal, Self

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    env: Literal["development", "production"] = "development"

    database_url: str = "postgresql://iracing:iracing_local@localhost:5432/telemetry"
    server_url: str = "http://localhost:8000"
    cors_origins: list[str] = ["http://localhost:5173"]
    api_key: str | None = None

    postgres_user: str = "iracing"
    postgres_password: str = "iracing_local"
    postgres_db: str = "telemetry"

    redis_host: str = "localhost"
    redis_port: int = 6379

    admin_username: str = "admin"
    admin_password: str | None = None
    admin_password_hash: str | None = None
    jwt_secret_key: str = "change-in-production-1234567890"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 1440

    llm_api_key: str | None = None
    llm_base_url: str = "https://generativelanguage.googleapis.com/v1beta/openai/"
    llm_model: str = "gemini-3.5-flash"

    iracing_telemetry_dir: str = os.path.expanduser(r"~\Documents\iRacing\telemetry")

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @model_validator(mode="after")
    def _validate_production_settings(self) -> Self:
        if self.env != "production":
            return self

        if not self.api_key or not self.api_key.strip():
            raise ValueError("API_KEY is required when ENV=production")

        if (
            self.jwt_secret_key == "change-in-production-1234567890"
            or len(self.jwt_secret_key.strip()) < 32
        ):
            raise ValueError("JWT_SECRET_KEY must be a random secret of at least 32 characters")

        if not self.admin_password_hash or not self.admin_password_hash.strip():
            raise ValueError("ADMIN_PASSWORD_HASH is required when ENV=production")

        if not self.admin_password_hash.startswith(("$2a$", "$2b$", "$2y$")):
            raise ValueError("ADMIN_PASSWORD_HASH must be a bcrypt hash")

        if self.admin_password:
            raise ValueError(
                "ADMIN_PASSWORD (plain text) is not allowed when ENV=production; "
                "use ADMIN_PASSWORD_HASH"
            )

        return self


settings = Settings()
