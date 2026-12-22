import logging
from datetime import timedelta

import pytest
from starlette.requests import Request

from telemetry.api.routes import auth as auth_routes
from telemetry.api.routes.auth import (
    LOGIN_FAIL_KEY_PREFIX,
    LOGIN_WINDOW_SECONDS,
    MAX_LOGIN_ATTEMPTS,
    _client_ip,
)
from telemetry.api.security import (
    create_access_token,
    decode_access_token,
    get_password_hash,
)
from telemetry.config import settings

ADMIN_PASSWORD = "secret-pass"
ADMIN_PASSWORD_HASH = get_password_hash(ADMIN_PASSWORD)


class FakeRedis:
    """Minimal in-memory stand-in for the sync Redis client used by auth routes."""

    def __init__(self):
        self.store: dict[str, int] = {}
        self.ttls: dict[str, int] = {}

    def get(self, key: str) -> str | None:
        value = self.store.get(key)
        return str(value) if value is not None else None

    def incr(self, key: str) -> int:
        self.store[key] = self.store.get(key, 0) + 1
        return self.store[key]

    def expire(self, key: str, ttl: int) -> bool:
        if key not in self.store:
            return False
        self.ttls[key] = ttl
        return True

    def delete(self, key: str) -> int:
        self.ttls.pop(key, None)
        return 1 if self.store.pop(key, None) is not None else 0

    def ttl(self, key: str) -> int:
        if key not in self.store:
            return -2
        return self.ttls.get(key, -1)


class FailingRedis:
    """Simulates an unreachable Redis server."""

    def get(self, key: str):
        raise ConnectionError("Redis unavailable")

    def incr(self, key: str):
        raise ConnectionError("Redis unavailable")

    def expire(self, key: str, ttl: int):
        raise ConnectionError("Redis unavailable")

    def delete(self, key: str):
        raise ConnectionError("Redis unavailable")

    def ttl(self, key: str):
        raise ConnectionError("Redis unavailable")


@pytest.fixture(autouse=True)
def fake_redis(monkeypatch):
    fake = FakeRedis()
    monkeypatch.setattr(auth_routes, "redis_sync", fake)
    return fake


@pytest.fixture
def admin_credentials(monkeypatch):
    monkeypatch.setattr(settings, "admin_username", "admin")
    monkeypatch.setattr(settings, "admin_password_hash", ADMIN_PASSWORD_HASH)
    monkeypatch.setattr(settings, "admin_password", None)


def _login(client, username: str, password: str, headers: dict[str, str] | None = None):
    return client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
        headers=headers or {},
    )


# ---------------------------------------------------------------------------
# POST /api/v1/auth/login
# ---------------------------------------------------------------------------


def test_login_success_returns_admin_token(client, admin_credentials):
    response = client.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": ADMIN_PASSWORD},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["token_type"] == "bearer"
    assert data["username"] == "admin"
    assert data["role"] == "admin"
    assert data["access_token"]

    payload = decode_access_token(data["access_token"])
    assert payload is not None
    assert payload["sub"] == "admin"
    assert payload["role"] == "admin"


@pytest.mark.parametrize(
    ("username", "password"),
    [
        ("admin", "wrong-password"),
        ("someone-else", ADMIN_PASSWORD),
    ],
    ids=["wrong-password", "wrong-username"],
)
def test_login_rejects_invalid_credentials(client, admin_credentials, username, password):
    response = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Incorrect username or password"
    assert response.headers["www-authenticate"] == "Bearer"


def test_login_rejects_when_admin_password_not_configured(client, monkeypatch):
    monkeypatch.setattr(settings, "admin_username", "admin")
    monkeypatch.setattr(settings, "admin_password_hash", None)
    monkeypatch.setattr(settings, "admin_password", None)

    response = client.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "anything"},
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Incorrect username or password"


# ---------------------------------------------------------------------------
# Login rate limiting
# ---------------------------------------------------------------------------


def test_login_rate_limit_blocks_after_five_failures(client, admin_credentials, fake_redis):
    for _ in range(MAX_LOGIN_ATTEMPTS):
        response = _login(client, "admin", "wrong-password")
        assert response.status_code == 401
        assert response.headers["www-authenticate"] == "Bearer"

    assert fake_redis.get(f"{LOGIN_FAIL_KEY_PREFIX}:testclient:admin") == str(MAX_LOGIN_ATTEMPTS)
    assert fake_redis.ttl(f"{LOGIN_FAIL_KEY_PREFIX}:testclient:admin") == LOGIN_WINDOW_SECONDS

    blocked_correct = _login(client, "admin", ADMIN_PASSWORD)
    assert blocked_correct.status_code == 429
    assert blocked_correct.json()["detail"] == "Too many login attempts. Try again later."
    retry_after = int(blocked_correct.headers["retry-after"])
    assert 1 <= retry_after <= LOGIN_WINDOW_SECONDS

    # The blocked response must not reveal whether the password would have been valid.
    blocked_wrong = _login(client, "admin", "another-wrong-password")
    assert blocked_wrong.status_code == 429
    assert blocked_wrong.json() == blocked_correct.json()
    assert blocked_wrong.headers["retry-after"] == blocked_correct.headers["retry-after"]
    assert "access_token" not in blocked_correct.json()


def test_successful_login_resets_failed_attempts(client, admin_credentials, fake_redis):
    for _ in range(3):
        assert _login(client, "admin", "wrong-password").status_code == 401

    assert _login(client, "admin", ADMIN_PASSWORD).status_code == 200
    assert fake_redis.get(f"{LOGIN_FAIL_KEY_PREFIX}:testclient:admin") is None

    for _ in range(MAX_LOGIN_ATTEMPTS):
        assert _login(client, "admin", "wrong-password").status_code == 401

    assert _login(client, "admin", ADMIN_PASSWORD).status_code == 429


def test_rate_limit_is_scoped_per_username(client, admin_credentials):
    for _ in range(MAX_LOGIN_ATTEMPTS):
        assert _login(client, "someone-else", ADMIN_PASSWORD).status_code == 401

    assert _login(client, "someone-else", ADMIN_PASSWORD).status_code == 429

    # Another username from the same IP is unaffected.
    assert _login(client, "admin", ADMIN_PASSWORD).status_code == 200


def test_rate_limit_is_scoped_per_ip(client, admin_credentials):
    blocked_ip_headers = {"X-Real-IP": "203.0.113.5"}

    for _ in range(MAX_LOGIN_ATTEMPTS):
        assert _login(client, "admin", "wrong-password").status_code == 401

    assert _login(client, "admin", ADMIN_PASSWORD).status_code == 429

    # Another client IP is unaffected.
    response = _login(client, "admin", ADMIN_PASSWORD, headers=blocked_ip_headers)
    assert response.status_code == 200


def test_x_forwarded_for_first_ip_is_used_when_x_real_ip_absent(client, admin_credentials):
    forwarded_headers = {"X-Forwarded-For": "198.51.100.7, 10.0.0.1"}

    for _ in range(MAX_LOGIN_ATTEMPTS):
        assert (
            _login(client, "admin", "wrong-password", headers=forwarded_headers).status_code == 401
        )

    assert _login(client, "admin", ADMIN_PASSWORD, headers=forwarded_headers).status_code == 429

    # A different forwarded client IP (even behind the same proxy hop) is not blocked.
    other_client = {"X-Forwarded-For": "198.51.100.8, 10.0.0.1"}
    assert _login(client, "admin", ADMIN_PASSWORD, headers=other_client).status_code == 200


def test_x_real_ip_takes_precedence_over_x_forwarded_for(client, admin_credentials):
    both_headers = {
        "X-Real-IP": "203.0.113.5",
        "X-Forwarded-For": "198.51.100.7, 10.0.0.1",
    }

    for _ in range(MAX_LOGIN_ATTEMPTS):
        assert _login(client, "admin", "wrong-password", headers=both_headers).status_code == 401

    assert _login(client, "admin", ADMIN_PASSWORD, headers=both_headers).status_code == 429

    # The failures were attributed to X-Real-IP, so the forwarded IP alone is not blocked.
    forwarded_only = {"X-Forwarded-For": "198.51.100.7, 10.0.0.1"}
    assert _login(client, "admin", ADMIN_PASSWORD, headers=forwarded_only).status_code == 200


def test_redis_failure_degrades_gracefully(client, admin_credentials, monkeypatch, caplog):
    monkeypatch.setattr(auth_routes, "redis_sync", FailingRedis())

    with caplog.at_level(logging.WARNING, logger="telemetry.api.routes.auth"):
        success = _login(client, "admin", ADMIN_PASSWORD)
        assert success.status_code == 200
        assert success.json()["access_token"]

        bad_password = _login(client, "admin", "wrong-password")
        assert bad_password.status_code == 401
        assert bad_password.json()["detail"] == "Incorrect username or password"
        assert bad_password.headers["www-authenticate"] == "Bearer"

        bad_username = _login(client, "someone-else", ADMIN_PASSWORD)
        assert bad_username.status_code == 401

    assert "Login rate limit unavailable" in caplog.text


def test_login_logs_audit_events_without_secrets(client, admin_credentials, caplog):
    with caplog.at_level(logging.INFO, logger="telemetry.api.routes.auth"):
        assert _login(client, "admin", "wrong-secret-value").status_code == 401
        success = _login(client, "admin", ADMIN_PASSWORD)
        assert success.status_code == 200

    warnings = [r.getMessage() for r in caplog.records if r.levelno == logging.WARNING]
    infos = [r.getMessage() for r in caplog.records if r.levelno == logging.INFO]

    assert any(
        "Failed admin login" in msg
        and "admin" in msg
        and "testclient" in msg
        and "attempts=1" in msg
        for msg in warnings
    )
    assert any(
        "Successful admin login" in msg and "admin" in msg and "testclient" in msg for msg in infos
    )
    assert "wrong-secret-value" not in caplog.text
    assert ADMIN_PASSWORD not in caplog.text
    assert success.json()["access_token"] not in caplog.text


def test_rate_limit_blocks_when_ttl_is_missing(client, admin_credentials, fake_redis):
    key = f"{LOGIN_FAIL_KEY_PREFIX}:testclient:admin"
    fake_redis.store[key] = str(MAX_LOGIN_ATTEMPTS)

    response = _login(client, "admin", ADMIN_PASSWORD)

    assert response.status_code == 429
    assert response.headers["retry-after"] == str(LOGIN_WINDOW_SECONDS)


def test_rate_limit_restores_ttl_when_counter_has_no_expiry(client, admin_credentials, fake_redis):
    key = f"{LOGIN_FAIL_KEY_PREFIX}:testclient:admin"
    fake_redis.store[key] = str(MAX_LOGIN_ATTEMPTS)

    response = _login(client, "admin", ADMIN_PASSWORD)

    assert response.status_code == 429
    assert response.headers["retry-after"] == str(LOGIN_WINDOW_SECONDS)
    assert fake_redis.ttls.get(key) == LOGIN_WINDOW_SECONDS


def test_expire_failure_after_first_failure_does_not_crash_login(
    client, admin_credentials, fake_redis, caplog
):
    def broken_expire(key, ttl):
        raise ConnectionError("Redis unavailable")

    fake_redis.expire = broken_expire

    response = _login(client, "admin", "wrong-password")

    assert response.status_code == 401
    key = f"{LOGIN_FAIL_KEY_PREFIX}:testclient:admin"
    assert fake_redis.get(key) == "1"
    assert "expire failed" in caplog.text


def test_rate_limit_uses_fallback_when_ttl_lookup_fails(client, admin_credentials, monkeypatch):
    class TtlFailingRedis(FakeRedis):
        def ttl(self, key: str) -> int:
            raise ConnectionError("Redis unavailable")

    failing_ttl = TtlFailingRedis()
    failing_ttl.store[f"{LOGIN_FAIL_KEY_PREFIX}:testclient:admin"] = str(MAX_LOGIN_ATTEMPTS)
    monkeypatch.setattr(auth_routes, "redis_sync", failing_ttl)

    response = _login(client, "admin", ADMIN_PASSWORD)

    assert response.status_code == 429
    assert response.headers["retry-after"] == str(LOGIN_WINDOW_SECONDS)


@pytest.mark.parametrize(
    ("headers", "client", "expected"),
    [
        ([("x-real-ip", "203.0.113.5")], ("10.0.0.1", 1234), "203.0.113.5"),
        ([("x-forwarded-for", "198.51.100.7, 10.0.0.1")], ("10.0.0.1", 1234), "198.51.100.7"),
        ([], ("10.0.0.1", 1234), "10.0.0.1"),
        ([], None, "unknown"),
    ],
    ids=["x-real-ip", "x-forwarded-for", "socket-peer", "unknown"],
)
def test_client_ip_resolution(headers, client, expected):
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/v1/auth/login",
        "headers": [(name.encode(), value.encode()) for name, value in headers],
        "client": client,
    }
    assert _client_ip(Request(scope)) == expected


# ---------------------------------------------------------------------------
# GET /api/v1/auth/me
# ---------------------------------------------------------------------------


def test_me_returns_current_admin(client):
    token = create_access_token({"sub": "admin", "role": "admin"})

    response = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 200
    assert response.json() == {"username": "admin", "role": "admin"}


def test_me_without_token_returns_401(client):
    response = client.get("/api/v1/auth/me")

    assert response.status_code == 401
    assert response.json()["detail"] == "Authentication required"


def test_me_with_non_admin_role_returns_403(client):
    token = create_access_token({"sub": "admin", "role": "driver"})

    response = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 403
    assert response.json()["detail"] == "Admin privileges required"


def test_me_with_expired_token_returns_401(client):
    token = create_access_token(
        {"sub": "admin", "role": "admin"},
        expires_delta=timedelta(seconds=-1),
    )

    response = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid or expired token"
