import logging

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field

from telemetry.api.deps import get_current_admin
from telemetry.api.security import create_access_token, verify_password
from telemetry.config import settings
from telemetry.redis import redis_sync

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["Auth"])

MAX_LOGIN_ATTEMPTS = 5
LOGIN_WINDOW_SECONDS = 300
LOGIN_FAIL_KEY_PREFIX = "login_fail"


class LoginRequest(BaseModel):
    username: str = Field(..., description="Admin username")
    password: str = Field(..., description="Admin password")


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    username: str
    role: str


class UserResponse(BaseModel):
    username: str
    role: str


def _client_ip(request: Request) -> str:
    real_ip = request.headers.get("x-real-ip")
    if real_ip and real_ip.strip():
        return real_ip.strip()

    forwarded_for = request.headers.get("x-forwarded-for")
    if forwarded_for:
        first_ip = forwarded_for.split(",")[0].strip()
        if first_ip:
            return first_ip

    if request.client and request.client.host:
        return request.client.host

    return "unknown"


def _login_fail_key(ip: str, username: str) -> str:
    return f"{LOGIN_FAIL_KEY_PREFIX}:{ip}:{username[:128]}"


def _get_login_attempts(key: str) -> int:
    try:
        raw = redis_sync.get(key)
        return int(raw) if raw is not None else 0
    except Exception as exc:
        logger.warning("Login rate limit unavailable (get failed): %s", exc)
        return 0


def _get_retry_after(key: str) -> int:
    try:
        ttl = redis_sync.ttl(key)
        if ttl is not None and int(ttl) > 0:
            return int(ttl)
    except Exception as exc:
        logger.warning("Login rate limit unavailable (ttl failed): %s", exc)
        return LOGIN_WINDOW_SECONDS
    # A counter without a TTL (e.g. a failed EXPIRE) must not lock the account forever.
    try:
        redis_sync.expire(key, LOGIN_WINDOW_SECONDS)
    except Exception as exc:
        logger.warning("Login rate limit unavailable (expire failed): %s", exc)
    return LOGIN_WINDOW_SECONDS


def _record_failed_attempt(key: str) -> int | None:
    try:
        attempts = int(redis_sync.incr(key))
    except Exception as exc:
        logger.warning("Login rate limit unavailable (incr failed): %s", exc)
        return None
    if attempts == 1:
        try:
            redis_sync.expire(key, LOGIN_WINDOW_SECONDS)
        except Exception as exc:
            logger.warning("Login rate limit unavailable (expire failed): %s", exc)
    return attempts


def _reset_failed_attempts(key: str) -> None:
    try:
        redis_sync.delete(key)
    except Exception as exc:
        logger.warning("Login rate limit unavailable (delete failed): %s", exc)


@router.post("/login", response_model=TokenResponse, summary="Admin Login")
def login(credentials: LoginRequest, request: Request):
    client_ip = _client_ip(request)
    fail_key = _login_fail_key(client_ip, credentials.username)

    attempts = _get_login_attempts(fail_key)
    if attempts >= MAX_LOGIN_ATTEMPTS:
        retry_after = _get_retry_after(fail_key)
        logger.warning(
            "Login rate limit exceeded for username=%r ip=%s attempts=%d",
            credentials.username,
            client_ip,
            attempts,
        )
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many login attempts. Try again later.",
            headers={"Retry-After": str(retry_after)},
        )

    configured_password = settings.admin_password_hash or settings.admin_password
    is_user_valid = credentials.username == settings.admin_username
    is_pwd_valid = configured_password and verify_password(
        credentials.password, configured_password
    )

    if not is_user_valid or not is_pwd_valid:
        failed_attempts = _record_failed_attempt(fail_key)
        logger.warning(
            "Failed admin login for username=%r ip=%s attempts=%s",
            credentials.username,
            client_ip,
            failed_attempts if failed_attempts is not None else "unavailable",
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    _reset_failed_attempts(fail_key)
    logger.info("Successful admin login for username=%r ip=%s", credentials.username, client_ip)

    access_token = create_access_token(data={"sub": credentials.username, "role": "admin"})

    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        username=credentials.username,
        role="admin",
    )


@router.get("/me", response_model=UserResponse, summary="Get Current User Profile")
def get_current_user(admin: dict = Depends(get_current_admin)):
    return UserResponse(username=admin["username"], role=admin["role"])
