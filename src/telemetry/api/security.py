import logging
import secrets
from datetime import UTC, datetime, timedelta

import bcrypt
import jwt

from telemetry.config import settings

logger = logging.getLogger(__name__)

_BCRYPT_PREFIXES = ("$2a$", "$2b$", "$2y$")


def verify_password(plain_password: str, hashed_or_plain: str) -> bool:
    if not plain_password or not hashed_or_plain:
        return False

    # Bcrypt hash (also accepts hashes created by the former passlib setup)
    if hashed_or_plain.startswith(_BCRYPT_PREFIXES):
        try:
            return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_or_plain.encode("utf-8"))
        except ValueError:
            return False

    # Plaintext fallback is only tolerated in development
    if settings.env != "development":
        return False

    logger.warning(
        "CRITICAL SECURITY WARNING: Falling back to plaintext password comparison! "
        "You MUST configure ADMIN_PASSWORD_HASH in your production .env file."
    )
    return secrets.compare_digest(plain_password.encode("utf-8"), hashed_or_plain.encode("utf-8"))


def get_password_hash(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def create_access_token(data: dict, expires_delta: timedelta | None = None) -> str:
    to_encode = data.copy()
    now = datetime.now(UTC)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(minutes=settings.access_token_expire_minutes)

    to_encode.update({"iat": now, "exp": expire})
    encoded_jwt = jwt.encode(to_encode, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)
    return encoded_jwt


def decode_access_token(token: str) -> dict | None:
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
        )
        return payload
    except jwt.PyJWTError:
        return None
