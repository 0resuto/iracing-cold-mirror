import json

import pytest

from telemetry.api.routes import ai as ai_routes
from telemetry.api.security import create_access_token
from telemetry.db.models import Lap, Player, Session, Telemetry

INSIGHTS = {
    "overall_score": 88.5,
    "summary": "Strong lap with a late brake release in Turn 5.",
    "critical_mistakes": [{"corner": "Turn 5", "description": "Early throttle", "time_loss": 0.2}],
    "corner_analyses": [],
    "model_name": "test-model",
}


class FakeRedis:
    def __init__(self, initial=None):
        self.store = dict(initial or {})
        self.setex_calls = []

    def get(self, key):
        return self.store.get(key)

    def setex(self, key, ttl, value):
        self.setex_calls.append((key, ttl, value))
        self.store[key] = value


@pytest.fixture
def auth_headers():
    token = create_access_token({"sub": "admin", "role": "admin"})
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def fake_redis(monkeypatch):
    fake = FakeRedis()
    monkeypatch.setattr(ai_routes, "redis_sync", fake)
    return fake


def _seed_player_session(db_session, track_name="Spa", car_name="GT3"):
    player = Player(name="Coach Test Driver")
    db_session.add(player)
    db_session.flush()
    session = Session(
        player_id=player.id,
        track_name=track_name,
        car_name=car_name,
        track_length=7000.0,
    )
    db_session.add(session)
    db_session.commit()
    return player, session


def _add_lap(db_session, session, lap_number, lap_time):
    lap = Lap(session_id=session.id, lap_number=lap_number, lap_time=lap_time)
    db_session.add(lap)
    db_session.commit()
    return lap


def _add_telemetry(db_session, lap, count=3, start_time=0.0, step=1.0):
    rows = [
        Telemetry(
            lap_id=lap.id,
            session_time=start_time + i * step,
            speed=200.0 - i,
            rpm=7000,
            gear=4,
            throttle=0.8,
            brake=0.1,
            wheel_angle=0.0,
            lap_dist_pct=min(0.99, i / max(count, 1)),
            lat_accel=1.2,
        )
        for i in range(count)
    ]
    db_session.add_all(rows)
    db_session.commit()
    return rows


def test_analyze_lap_unknown_lap_returns_404(client, fake_redis, auth_headers):
    response = client.post("/api/v1/ai/analyze-lap", json={"lap_id": 999}, headers=auth_headers)

    assert response.status_code == 404
    assert response.json()["detail"] == "Selected lap not found"
    assert fake_redis.setex_calls == []


def test_analyze_lap_without_reference_lap_returns_400(
    client, db_session, fake_redis, auth_headers
):
    _, session = _seed_player_session(db_session)
    lap = _add_lap(db_session, session, lap_number=1, lap_time=0.0)
    _add_telemetry(db_session, lap)

    response = client.post("/api/v1/ai/analyze-lap", json={"lap_id": lap.id}, headers=auth_headers)

    assert response.status_code == 400
    assert response.json()["detail"] == "No suitable reference lap found"
    assert fake_redis.setex_calls == []


def test_analyze_lap_missing_telemetry_returns_404(client, db_session, fake_redis, auth_headers):
    _, session = _seed_player_session(db_session)
    slow = _add_lap(db_session, session, 1, 90.5)
    fast = _add_lap(db_session, session, 2, 89.0)
    _add_telemetry(db_session, fast)

    response = client.post("/api/v1/ai/analyze-lap", json={"lap_id": slow.id}, headers=auth_headers)

    assert response.status_code == 404
    assert response.json()["detail"] == "Telemetry points missing for analysis"
    assert fake_redis.setex_calls == []


def test_analyze_lap_llm_failure_returns_generic_502(
    client, db_session, fake_redis, auth_headers, monkeypatch
):
    _, session = _seed_player_session(db_session)
    slow = _add_lap(db_session, session, 1, 90.5)
    fast = _add_lap(db_session, session, 2, 89.0)
    _add_telemetry(db_session, slow)
    _add_telemetry(db_session, fast)

    def failing_generator(**kwargs):
        raise RuntimeError("internal provider text")

    monkeypatch.setattr(ai_routes, "generate_coach_insights", failing_generator)

    response = client.post("/api/v1/ai/analyze-lap", json={"lap_id": slow.id}, headers=auth_headers)

    assert response.status_code == 502
    assert response.json()["detail"] == "AI analysis is temporarily unavailable"
    assert "internal provider text" not in response.text
    assert fake_redis.setex_calls == []


def test_analyze_lap_success_caches_insights(
    client, db_session, fake_redis, auth_headers, monkeypatch
):
    _, session = _seed_player_session(db_session)
    slow = _add_lap(db_session, session, 1, 90.5)
    fast = _add_lap(db_session, session, 2, 89.0)
    _add_telemetry(db_session, slow)
    _add_telemetry(db_session, fast)

    calls = []

    def fake_generator(**kwargs):
        calls.append(kwargs)
        return dict(INSIGHTS)

    monkeypatch.setattr(ai_routes, "generate_coach_insights", fake_generator)

    response = client.post("/api/v1/ai/analyze-lap", json={"lap_id": slow.id}, headers=auth_headers)

    assert response.status_code == 200
    assert response.json() == INSIGHTS
    assert len(calls) == 1
    assert calls[0]["track_name"] == "Spa"
    assert calls[0]["car_name"] == "GT3"
    assert calls[0]["lap_time"] == 90.5
    assert calls[0]["ref_lap_time"] == 89.0
    assert calls[0]["corners_data"] == []

    cache_key = f"ai_analysis:{slow.id}:{fast.id}"
    assert fake_redis.setex_calls == [(cache_key, 86400, json.dumps(INSIGHTS))]
    assert json.loads(fake_redis.store[cache_key]) == INSIGHTS

    # A second request is served from Redis without calling the LLM again.
    second = client.post("/api/v1/ai/analyze-lap", json={"lap_id": slow.id}, headers=auth_headers)
    assert second.status_code == 200
    assert second.json() == INSIGHTS
    assert len(calls) == 1


def test_analyze_lap_returns_cached_result(client, db_session, auth_headers, monkeypatch):
    _, session = _seed_player_session(db_session)
    slow = _add_lap(db_session, session, 1, 90.5)
    fast = _add_lap(db_session, session, 2, 89.0)
    cache_key = f"ai_analysis:{slow.id}:{fast.id}"
    fake = FakeRedis({cache_key: json.dumps(INSIGHTS)})
    monkeypatch.setattr(ai_routes, "redis_sync", fake)

    def fail_if_called(**kwargs):
        raise AssertionError("generator should not be called on cache hit")

    monkeypatch.setattr(ai_routes, "generate_coach_insights", fail_if_called)

    response = client.post("/api/v1/ai/analyze-lap", json={"lap_id": slow.id}, headers=auth_headers)

    assert response.status_code == 200
    assert response.json() == INSIGHTS
    assert fake.setex_calls == []


def test_analyze_lap_ignores_corrupted_cache(
    client, db_session, fake_redis, auth_headers, monkeypatch
):
    _, session = _seed_player_session(db_session)
    slow = _add_lap(db_session, session, 1, 90.5)
    fast = _add_lap(db_session, session, 2, 89.0)
    _add_telemetry(db_session, slow)
    _add_telemetry(db_session, fast)
    cache_key = f"ai_analysis:{slow.id}:{fast.id}"
    fake_redis.store[cache_key] = "{corrupted"

    calls = []

    def fake_generator(**kwargs):
        calls.append(kwargs)
        return dict(INSIGHTS)

    monkeypatch.setattr(ai_routes, "generate_coach_insights", fake_generator)

    response = client.post("/api/v1/ai/analyze-lap", json={"lap_id": slow.id}, headers=auth_headers)

    assert response.status_code == 200
    assert response.json() == INSIGHTS
    assert len(calls) == 1
    assert json.loads(fake_redis.store[cache_key]) == INSIGHTS


def test_analyze_lap_uses_explicit_reference_lap(
    client, db_session, fake_redis, auth_headers, monkeypatch
):
    _, session = _seed_player_session(db_session)
    fast = _add_lap(db_session, session, 1, 88.0)
    slow = _add_lap(db_session, session, 2, 90.5)
    _add_telemetry(db_session, fast)
    _add_telemetry(db_session, slow)

    calls = []

    def fake_generator(**kwargs):
        calls.append(kwargs)
        return dict(INSIGHTS)

    monkeypatch.setattr(ai_routes, "generate_coach_insights", fake_generator)

    response = client.post(
        "/api/v1/ai/analyze-lap",
        json={"lap_id": fast.id, "reference_lap_id": slow.id},
        headers=auth_headers,
    )

    assert response.status_code == 200
    assert len(calls) == 1
    assert calls[0]["lap_time"] == 88.0
    assert calls[0]["ref_lap_time"] == 90.5
    assert fake_redis.setex_calls[0][0] == f"ai_analysis:{fast.id}:{slow.id}"


def test_load_lap_telemetry_default_keeps_small_laps_intact(db_session):
    _, session = _seed_player_session(db_session)
    lap = _add_lap(db_session, session, 1, 90.0)
    _add_telemetry(db_session, lap, count=15)

    rows = ai_routes._load_lap_telemetry(db_session, lap.id)

    assert [row.session_time for row in rows] == [float(i) for i in range(15)]
    assert all(isinstance(row, Telemetry) for row in rows)
    assert all(row.lap_id == lap.id for row in rows)


def test_load_lap_telemetry_samples_evenly_over_cap(db_session):
    _, session = _seed_player_session(db_session)
    lap = _add_lap(db_session, session, 1, 90.0)
    _add_telemetry(db_session, lap, count=25)

    rows = ai_routes._load_lap_telemetry(db_session, lap.id, max_points=10)

    # step = ceil(25 / 10) = 3 -> points 0, 3, 6, ..., 24 (9 points, <= 10)
    assert [row.session_time for row in rows] == [
        0.0,
        3.0,
        6.0,
        9.0,
        12.0,
        15.0,
        18.0,
        21.0,
        24.0,
    ]
    assert all(isinstance(row, Telemetry) for row in rows)
    assert all(row.lap_id == lap.id for row in rows)


@pytest.mark.parametrize("max_points", [1, 4, 10, 24, 25])
def test_load_lap_telemetry_respects_max_points(db_session, max_points):
    _, session = _seed_player_session(db_session)
    lap = _add_lap(db_session, session, 1, 90.0)
    _add_telemetry(db_session, lap, count=25)

    rows = ai_routes._load_lap_telemetry(db_session, lap.id, max_points=max_points)

    times = [row.session_time for row in rows]
    assert 0 < len(rows) <= max_points
    assert times == sorted(times)
    assert times[0] == 0.0


def test_load_lap_telemetry_returns_empty_without_points(db_session):
    _, session = _seed_player_session(db_session)
    lap = _add_lap(db_session, session, 1, 90.0)

    assert ai_routes._load_lap_telemetry(db_session, lap.id) == []
