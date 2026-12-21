from datetime import timedelta

import pytest

from telemetry.api.security import (
    create_access_token,
    decode_access_token,
    get_password_hash,
)
from telemetry.config import settings

ADMIN_PASSWORD = "secret-pass"
ADMIN_PASSWORD_HASH = get_password_hash(ADMIN_PASSWORD)


@pytest.fixture
def admin_credentials(monkeypatch):
    monkeypatch.setattr(settings, "admin_username", "admin")
    monkeypatch.setattr(settings, "admin_password_hash", ADMIN_PASSWORD_HASH)
    monkeypatch.setattr(settings, "admin_password", None)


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
