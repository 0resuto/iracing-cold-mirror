import asyncio
import re
from datetime import UTC, datetime, timedelta

import bcrypt
import jwt
import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from starlette.websockets import WebSocketDisconnect

from telemetry.api.deps import verify_api_key
from telemetry.api.security import (
    create_access_token,
    decode_access_token,
    get_password_hash,
    verify_password,
)
from telemetry.config import Settings, settings

# Valid bcrypt hash of "valid-password" (low cost factor for fast tests).
VALID_BCRYPT_HASH = "$2b$04$ZQ.FRMfrQPL76OoorpVcu.LUPKiOEgpzradgHdU63RoOR/HFDgKzW"


# ---------------------------------------------------------------------------
# Password hashing
# ---------------------------------------------------------------------------


def test_password_hash_roundtrip():
    hashed = get_password_hash("correct horse battery staple")

    assert hashed.startswith("$2b$")
    assert verify_password("correct horse battery staple", hashed) is True
    assert verify_password("wrong password", hashed) is False


def test_password_hash_rejects_password_over_72_bytes():
    with pytest.raises(ValueError):
        get_password_hash("x" * 73)


def test_verify_password_rejects_empty_inputs():
    assert verify_password("", VALID_BCRYPT_HASH) is False
    assert verify_password("password", "") is False


def test_verify_password_accepts_legacy_bcrypt_prefixes():
    password = "legacy-password"
    hash_2a = bcrypt.hashpw(
        password.encode("utf-8"), bcrypt.gensalt(rounds=4, prefix=b"2a")
    ).decode("utf-8")
    hash_2y = "$2y$" + hash_2a[4:]

    assert verify_password(password, hash_2a) is True
    assert verify_password(password, hash_2y) is True


def test_malformed_stored_hash_returns_false(monkeypatch):
    monkeypatch.setattr(settings, "env", "development")

    assert verify_password("whatever", "$2b$12$not-a-valid-hash") is False
    assert verify_password("whatever", "$2b$12$") is False
    assert verify_password("x" * 73, VALID_BCRYPT_HASH) is False


def test_plaintext_password_allowed_in_development(monkeypatch):
    monkeypatch.setattr(settings, "env", "development")

    assert verify_password("plain-secret", "plain-secret") is True
    assert verify_password("wrong", "plain-secret") is False


def test_plaintext_password_rejected_in_production(monkeypatch):
    monkeypatch.setattr(settings, "env", "production")

    assert verify_password("plain-secret", "plain-secret") is False
    # Bcrypt hashes keep working in production.
    assert verify_password("valid-password", VALID_BCRYPT_HASH) is True


# ---------------------------------------------------------------------------
# JWT tokens
# ---------------------------------------------------------------------------


def test_create_and_decode_access_token_roundtrip():
    token = create_access_token({"sub": "admin", "role": "admin"})

    payload = decode_access_token(token)
    assert payload is not None
    assert payload["sub"] == "admin"
    assert payload["role"] == "admin"


def test_decode_expired_token_returns_none():
    token = create_access_token({"sub": "admin"}, expires_delta=timedelta(seconds=-1))

    assert decode_access_token(token) is None


def test_decode_token_signed_with_other_secret_returns_none():
    token = jwt.encode(
        {"sub": "admin", "exp": datetime.now(UTC) + timedelta(minutes=5)},
        "another-secret-key-that-is-long-enough-1234567890",
        algorithm=settings.jwt_algorithm,
    )

    assert decode_access_token(token) is None


def test_decode_tampered_token_returns_none():
    token = create_access_token({"sub": "admin"})
    header, payload, signature = token.split(".")
    replacement = ("A" if signature[0] != "A" else "B") + signature[1:]

    assert decode_access_token(f"{header}.{payload}.{replacement}") is None
    assert decode_access_token("not-a-jwt") is None


# ---------------------------------------------------------------------------
# Settings production validation
# ---------------------------------------------------------------------------


def _production_settings(**overrides: object) -> Settings:
    values: dict[str, object] = {
        "env": "production",
        "api_key": "test-key",
        "jwt_secret_key": "x" * 40,
        "admin_password_hash": VALID_BCRYPT_HASH,
        "admin_password": None,
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)


def test_production_settings_accepts_valid_config():
    cfg = _production_settings()

    assert cfg.env == "production"
    assert cfg.api_key == "test-key"


@pytest.mark.parametrize(
    ("jwt_secret_key", "label"),
    [
        ("change-in-production-1234567890", "default secret"),
        ("too-short", "short secret"),
        (" " * 40, "whitespace secret"),
    ],
)
def test_production_settings_rejects_weak_jwt_secret(jwt_secret_key, label):
    message = "JWT_SECRET_KEY must be a random secret of at least 32 characters"
    with pytest.raises(ValidationError, match=re.escape(message)):
        _production_settings(jwt_secret_key=jwt_secret_key)


@pytest.mark.parametrize("api_key", [None, "", "   "])
def test_production_settings_rejects_missing_api_key(api_key):
    message = "API_KEY is required when ENV=production"
    with pytest.raises(ValidationError, match=re.escape(message)):
        _production_settings(api_key=api_key)


@pytest.mark.parametrize("admin_password_hash", [None, "", "   "])
def test_production_settings_rejects_missing_admin_password_hash(admin_password_hash):
    message = "ADMIN_PASSWORD_HASH is required when ENV=production"
    with pytest.raises(ValidationError, match=re.escape(message)):
        _production_settings(admin_password_hash=admin_password_hash)


def test_production_settings_rejects_plaintext_admin_password():
    message = (
        "ADMIN_PASSWORD (plain text) is not allowed when ENV=production; use ADMIN_PASSWORD_HASH"
    )
    with pytest.raises(ValidationError, match=re.escape(message)):
        _production_settings(admin_password="plain-text")


@pytest.mark.parametrize("admin_password_hash", ["plain-password", "not-a-hash", "$1$legacy$hash"])
def test_production_settings_rejects_non_bcrypt_password_hash(admin_password_hash):
    message = "ADMIN_PASSWORD_HASH must be a bcrypt hash"
    with pytest.raises(ValidationError, match=re.escape(message)):
        _production_settings(admin_password_hash=admin_password_hash)


def test_development_settings_keep_working_with_defaults():
    cfg = Settings(_env_file=None, env="development", api_key=None)

    assert cfg.env == "development"
    assert cfg.api_key is None


# ---------------------------------------------------------------------------
# API key verification
# ---------------------------------------------------------------------------


def test_verify_api_key_allows_missing_key_in_development(monkeypatch):
    monkeypatch.setattr(settings, "env", "development")

    monkeypatch.setattr(settings, "api_key", None)
    assert verify_api_key(None) is None

    monkeypatch.setattr(settings, "api_key", "   ")
    assert verify_api_key(None) is None


def test_verify_api_key_raises_503_in_production_without_key(monkeypatch):
    monkeypatch.setattr(settings, "env", "production")
    monkeypatch.setattr(settings, "api_key", None)

    with pytest.raises(HTTPException) as exc_info:
        verify_api_key(None)

    assert exc_info.value.status_code == 503
    assert exc_info.value.detail == "API key is not configured"


@pytest.mark.parametrize("header_key", [None, "wrong-key"])
def test_verify_api_key_rejects_missing_or_wrong_key(monkeypatch, header_key):
    monkeypatch.setattr(settings, "env", "production")
    monkeypatch.setattr(settings, "api_key", "correct-key")

    with pytest.raises(HTTPException) as exc_info:
        verify_api_key(header_key)

    assert exc_info.value.status_code == 401
    assert exc_info.value.detail == "Invalid or missing API Key"


def test_verify_api_key_accepts_correct_key(monkeypatch):
    monkeypatch.setattr(settings, "env", "production")
    monkeypatch.setattr(settings, "api_key", "correct-key")

    assert verify_api_key("correct-key") is None


# ---------------------------------------------------------------------------
# Telemetry publisher WebSocket
# ---------------------------------------------------------------------------


def test_publish_websocket_rejected_when_api_key_not_configured(client, monkeypatch):
    monkeypatch.setattr(settings, "env", "production")
    monkeypatch.setattr(settings, "api_key", None)

    with (
        pytest.raises(WebSocketDisconnect) as exc_info,
        client.websocket_connect("/api/v1/ws/telemetry/publish"),
    ):
        pass

    assert exc_info.value.code == 4003
    assert exc_info.value.reason == "API key is not configured"


def test_publish_websocket_rejected_with_wrong_api_key(client, monkeypatch):
    monkeypatch.setattr(settings, "env", "production")
    monkeypatch.setattr(settings, "api_key", "correct-key")

    with (
        pytest.raises(WebSocketDisconnect) as exc_info,
        client.websocket_connect(
            "/api/v1/ws/telemetry/publish", headers={"X-API-Key": "wrong-key"}
        ),
    ):
        pass

    assert exc_info.value.code == 4003
    assert exc_info.value.reason == "Forbidden"


def test_plaintext_non_ascii_password_in_development(monkeypatch):
    monkeypatch.setattr(settings, "env", "development")

    assert verify_password("пароль-админа", "пароль-админа") is True
    assert verify_password("другой-пароль", "пароль-админа") is False


def test_verify_api_key_handles_non_ascii_header(monkeypatch):
    monkeypatch.setattr(settings, "env", "production")
    monkeypatch.setattr(settings, "api_key", "секретный-ключ")

    assert verify_api_key("секретный-ключ") is None
    with pytest.raises(HTTPException) as exc_info:
        verify_api_key("неверный-ключ")
    assert exc_info.value.status_code == 401


def test_publish_websocket_non_ascii_key_rejected_without_crashing(monkeypatch):
    from telemetry.api.routes import live

    class FakeWebSocket:
        headers = {"X-API-Key": "неверный-ключ"}

        def __init__(self):
            self.closed = None

        async def close(self, code: int = 1000, reason: str = ""):
            self.closed = (code, reason)

        async def accept(self):
            raise AssertionError("publisher must not be accepted with a wrong key")

    monkeypatch.setattr(settings, "env", "production")
    monkeypatch.setattr(settings, "api_key", "correct-key")
    ws = FakeWebSocket()

    asyncio.run(live.websocket_publish_telemetry(ws))

    assert ws.closed == (4003, "Forbidden")
