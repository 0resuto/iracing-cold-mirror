import hashlib
import json
import uuid

import pytest

from telemetry.api.routes import history
from telemetry.api.security import create_access_token
from telemetry.config import settings
from telemetry.db.models import Lap, Player, Sector, Session, Telemetry


class FakeRedisSync:
    def __init__(self, store: dict[str, str] | None = None):
        self.store = dict(store or {})
        self.setex_calls: list[tuple[str, int, str]] = []
        self.get_calls: list[str] = []
        self.delete_calls: list[str] = []

    def setex(self, key: str, ttl: int, value: str) -> None:
        self.setex_calls.append((key, ttl, value))
        self.store[key] = value

    def get(self, key: str) -> str | None:
        self.get_calls.append(key)
        return self.store.get(key)

    def delete(self, key: str) -> None:
        self.delete_calls.append(key)
        self.store.pop(key, None)

    def scan_iter(self, match: str = "*"):
        prefix = match.rstrip("*")
        for key in list(self.store):
            if key.startswith(prefix):
                yield key

    def ttl(self, key: str) -> int:
        return 600 if key in self.store else -2


def _allow_dev_upload(monkeypatch):
    monkeypatch.setattr(settings, "env", "development")
    monkeypatch.setattr(settings, "api_key", None)


def _add_telemetry(db_session, lap_id: int, points: list[tuple[float, float]]) -> None:
    for session_time, lap_dist_pct in points:
        db_session.add(
            Telemetry(
                lap_id=lap_id,
                session_time=session_time,
                lap_dist_pct=lap_dist_pct,
                speed=200.0,
                rpm=7000,
                gear=4,
                throttle=1.0,
                brake=0.0,
                wheel_angle=0.0,
            )
        )


def _seed_lap(db_session, *, track_name: str = "Spa", lap_time: float = 90.0) -> Lap:
    player = Player(name=f"Driver-{track_name}-{lap_time}")
    db_session.add(player)
    db_session.flush()

    session = Session(player_id=player.id, track_name=track_name, car_name="GT3")
    db_session.add(session)
    db_session.flush()

    lap = Lap(session_id=session.id, lap_number=1, lap_time=lap_time)
    db_session.add(lap)
    db_session.flush()
    return lap


# ---------------------------------------------------------------------------
# Background import task
# ---------------------------------------------------------------------------


def test_process_file_in_background_success(tmp_path, monkeypatch):
    upload = tmp_path / "session.ibt"
    upload.write_bytes(b"fake ibt")
    fake_redis = FakeRedisSync()
    monkeypatch.setattr(history, "redis_sync", fake_redis)

    import_calls = []

    def fake_import(path, session_factory, progress_callback=None):
        import_calls.append((path, session_factory, progress_callback))
        progress_callback(1, 4)
        progress_callback(2, 4)
        progress_callback(1, 0)
        return True

    monkeypatch.setattr(history, "import_ibt_to_db", fake_import)

    history.process_file_in_background(str(upload), "task-success")

    assert len(import_calls) == 1
    path, session_factory, progress_callback = import_calls[0]
    assert path == str(upload)
    assert session_factory is history.SessionLocal
    assert callable(progress_callback)
    assert not upload.exists()

    assert fake_redis.setex_calls == [
        (
            "import:task-success",
            600,
            json.dumps({"status": "processing", "progress": 25.0}),
        ),
        (
            "import:task-success",
            600,
            json.dumps({"status": "processing", "progress": 50.0}),
        ),
        ("import:task-success", 600, json.dumps({"status": "done"})),
    ]
    assert json.loads(fake_redis.store["import:task-success"]) == {"status": "done"}


def test_process_file_in_background_skips_already_imported_file(tmp_path, monkeypatch):
    upload = tmp_path / "duplicate.ibt"
    upload.write_bytes(b"duplicate")
    fake_redis = FakeRedisSync()
    monkeypatch.setattr(history, "redis_sync", fake_redis)
    monkeypatch.setattr(history, "import_ibt_to_db", lambda *args, **kwargs: False)

    history.process_file_in_background(str(upload), "task-skip")

    assert json.loads(fake_redis.store["import:task-skip"]) == {
        "status": "skipped",
        "message": "File already imported",
    }
    assert not upload.exists()


def test_process_file_in_background_hides_import_error_details(tmp_path, monkeypatch, caplog):
    upload = tmp_path / "broken.ibt"
    upload.write_bytes(b"broken")
    fake_redis = FakeRedisSync()
    monkeypatch.setattr(history, "redis_sync", fake_redis)

    def failing_import(*args, **kwargs):
        raise RuntimeError("secret detail")

    monkeypatch.setattr(history, "import_ibt_to_db", failing_import)

    with caplog.at_level("ERROR", logger=history.logger.name):
        history.process_file_in_background(str(upload), "task-error")

    raw = fake_redis.store["import:task-error"]
    assert json.loads(raw) == {"status": "error", "message": "Import failed"}
    assert "secret detail" not in raw
    assert "task-error" in caplog.text
    assert not upload.exists()


# ---------------------------------------------------------------------------
# Upload endpoint
# ---------------------------------------------------------------------------


def test_upload_rejects_oversized_content_length(client, monkeypatch):
    _allow_dev_upload(monkeypatch)
    monkeypatch.setattr(history, "MAX_UPLOAD_SIZE", 10)
    fake_redis = FakeRedisSync()
    monkeypatch.setattr(history, "redis_sync", fake_redis)

    response = client.post(
        "/api/v1/sessions/upload",
        files={"file": ("big.ibt", b"x" * 64, "application/octet-stream")},
    )

    assert response.status_code == 413
    assert "File too large" in response.json()["detail"]
    assert fake_redis.setex_calls == []


def test_upload_rejects_streamed_body_over_limit(client, monkeypatch):
    _allow_dev_upload(monkeypatch)
    monkeypatch.setattr(history, "MAX_UPLOAD_SIZE", 8)
    fake_redis = FakeRedisSync()
    monkeypatch.setattr(history, "redis_sync", fake_redis)
    scheduled = []
    monkeypatch.setattr(history, "process_file_in_background", lambda *args: scheduled.append(args))

    boundary = "----testboundary"
    body = (
        f"--{boundary}\r\n"
        'Content-Disposition: form-data; name="file"; filename="big.ibt"\r\n'
        "Content-Type: application/octet-stream\r\n\r\n"
        "0123456789abcdef\r\n"
        f"--{boundary}--\r\n"
    ).encode()

    response = client.post(
        "/api/v1/sessions/upload",
        content=iter([body[:40], body[40:]]),
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
    )

    assert response.status_code == 413
    assert "File too large" in response.json()["detail"]
    assert fake_redis.setex_calls == []
    assert scheduled == []


def test_upload_accepts_file_and_schedules_background_import(client, monkeypatch):
    _allow_dev_upload(monkeypatch)
    fake_redis = FakeRedisSync()
    monkeypatch.setattr(history, "redis_sync", fake_redis)

    scheduled = []

    def fake_process(tmp_path, task_id):
        scheduled.append((tmp_path, task_id))

    monkeypatch.setattr(history, "process_file_in_background", fake_process)

    response = client.post(
        "/api/v1/sessions/upload",
        files={"file": ("session.ibt", b"ibt-content", "application/octet-stream")},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "accepted"
    task_id = data["task_id"]
    assert str(uuid.UUID(task_id)) == task_id

    key = f"import:{task_id}"
    assert fake_redis.setex_calls == [
        (key, 600, json.dumps({"status": "processing"})),
    ]
    assert fake_redis.store[key] == json.dumps({"status": "processing"})
    assert len(scheduled) == 1
    tmp_path, scheduled_task_id = scheduled[0]
    assert scheduled_task_id == task_id
    assert tmp_path.endswith(".ibt")


def test_upload_skips_import_early_when_file_is_already_imported(client, db_session, monkeypatch):
    _allow_dev_upload(monkeypatch)
    fake_redis = FakeRedisSync()
    monkeypatch.setattr(history, "redis_sync", fake_redis)
    scheduled = []
    monkeypatch.setattr(history, "process_file_in_background", lambda *args: scheduled.append(args))

    content = b"already-imported-ibt-content"
    player = Player(name="Existing Player")
    db_session.add(player)
    db_session.flush()
    db_session.add(
        Session(
            player_id=player.id,
            track_name="Spa",
            file_hash=hashlib.sha256(content).hexdigest(),
        )
    )
    db_session.commit()

    response = client.post(
        "/api/v1/sessions/upload",
        files={"file": ("session.ibt", content, "application/octet-stream")},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "accepted"
    assert json.loads(fake_redis.store[f"import:{data['task_id']}"]) == {
        "status": "skipped",
        "message": "File already imported",
    }
    assert scheduled == []


def test_recover_interrupted_imports_marks_only_processing_tasks(monkeypatch):
    fake_redis = FakeRedisSync(
        {
            "import:stuck": json.dumps({"status": "processing", "progress": 40.0}),
            "import:done": json.dumps({"status": "done"}),
            "other:key": json.dumps({"status": "processing"}),
        }
    )
    monkeypatch.setattr(history, "redis_sync", fake_redis)

    recovered = history.recover_interrupted_imports()

    assert recovered == 1
    stuck = json.loads(fake_redis.store["import:stuck"])
    assert stuck["status"] == "error"
    assert "interrupted" in stuck["message"]
    assert json.loads(fake_redis.store["import:done"]) == {"status": "done"}
    assert json.loads(fake_redis.store["other:key"])["status"] == "processing"


def test_recover_interrupted_imports_survives_redis_errors(monkeypatch):
    class BrokenRedis(FakeRedisSync):
        def scan_iter(self, match: str = "*"):
            raise ConnectionError("redis down")

    monkeypatch.setattr(history, "redis_sync", BrokenRedis())

    assert history.recover_interrupted_imports() == 0


def test_app_startup_recovers_interrupted_imports(monkeypatch):
    from fastapi.testclient import TestClient

    from telemetry.api.app import app

    fake_redis = FakeRedisSync({"import:stuck": json.dumps({"status": "processing"})})
    monkeypatch.setattr(history, "redis_sync", fake_redis)

    with TestClient(app) as test_client:
        assert test_client.get("/api/v1/status").status_code == 200

    assert json.loads(fake_redis.store["import:stuck"])["status"] == "error"


def test_upload_returns_500_if_redis_fails_mid_stream(client, monkeypatch):
    _allow_dev_upload(monkeypatch)

    class FailingRedis(FakeRedisSync):
        def setex(self, key: str, ttl: int, value: str) -> None:
            raise RuntimeError("redis down")

    monkeypatch.setattr(history, "redis_sync", FailingRedis())
    scheduled = []
    monkeypatch.setattr(history, "process_file_in_background", lambda *args: scheduled.append(args))

    response = client.post(
        "/api/v1/sessions/upload",
        files={"file": ("session.ibt", b"ibt-content", "application/octet-stream")},
    )

    assert response.status_code == 500
    assert response.json()["detail"] == "Upload failed mid-stream"
    assert scheduled == []


# ---------------------------------------------------------------------------
# Upload status endpoint
# ---------------------------------------------------------------------------


def test_upload_status_unknown_task_returns_404(client, monkeypatch):
    monkeypatch.setattr(history, "redis_sync", FakeRedisSync())

    response = client.get("/api/v1/sessions/upload/missing-task")

    assert response.status_code == 404
    assert response.json()["detail"] == "Task not found"


def test_upload_status_processing_keeps_redis_key(client, monkeypatch):
    payload = {"status": "processing", "progress": 42.5}
    fake_redis = FakeRedisSync({"import:task-1": json.dumps(payload)})
    monkeypatch.setattr(history, "redis_sync", fake_redis)

    response = client.get("/api/v1/sessions/upload/task-1")

    assert response.status_code == 200
    assert response.json() == payload
    assert fake_redis.get_calls == ["import:task-1"]
    assert fake_redis.delete_calls == []
    assert "import:task-1" in fake_redis.store


@pytest.mark.parametrize(
    "payload",
    [
        {"status": "done"},
        {"status": "error", "message": "Import failed"},
        {"status": "skipped", "message": "File already imported"},
    ],
)
def test_upload_status_terminal_state_deletes_redis_key(client, monkeypatch, payload):
    fake_redis = FakeRedisSync({"import:task-2": json.dumps(payload)})
    monkeypatch.setattr(history, "redis_sync", fake_redis)

    response = client.get("/api/v1/sessions/upload/task-2")

    assert response.status_code == 200
    assert response.json() == payload
    assert fake_redis.delete_calls == ["import:task-2"]
    assert "import:task-2" not in fake_redis.store


# ---------------------------------------------------------------------------
# Lap telemetry, ideal lap and delta endpoints
# ---------------------------------------------------------------------------


def test_lap_telemetry_returns_404_when_lap_has_no_data(client):
    response = client.get("/api/v1/laps/999/telemetry")

    assert response.status_code == 404
    assert response.json()["detail"] == "Lap not found"


def test_lap_telemetry_returns_all_points_with_default_max_points(client, db_session):
    lap = _seed_lap(db_session)
    _add_telemetry(db_session, lap.id, [(float(t), t / 10) for t in range(6)])
    db_session.commit()

    response = client.get(f"/api/v1/laps/{lap.id}/telemetry")

    assert response.status_code == 200
    data = response.json()
    assert len(data) == 6
    assert [point["session_time"] for point in data] == [0.0, 1.0, 2.0, 3.0, 4.0, 5.0]


def test_lap_telemetry_downsamples_with_max_points(client, db_session):
    lap = _seed_lap(db_session)
    _add_telemetry(db_session, lap.id, [(float(t), t / 10) for t in range(10)])
    db_session.commit()

    response = client.get(f"/api/v1/laps/{lap.id}/telemetry?max_points=5")

    assert response.status_code == 200
    data = response.json()
    assert [point["session_time"] for point in data] == [0.0, 2.0, 4.0, 6.0, 8.0]


def test_lap_telemetry_never_returns_more_than_max_points(client, db_session):
    lap = _seed_lap(db_session)
    _add_telemetry(db_session, lap.id, [(float(t), t / 10) for t in range(7)])
    db_session.commit()

    response = client.get(f"/api/v1/laps/{lap.id}/telemetry?max_points=3")

    assert response.status_code == 200
    data = response.json()
    assert len(data) == 3
    assert [point["session_time"] for point in data] == [0.0, 3.0, 6.0]


def test_lap_telemetry_rejects_non_positive_max_points(client):
    response = client.get("/api/v1/laps/1/telemetry?max_points=0")

    assert response.status_code == 422


def test_ideal_lap_returns_404_when_no_sectors(client):
    response = client.get("/api/v1/players/1/ideal_lap?track_name=Spa")

    assert response.status_code == 404
    assert response.json()["detail"] == "No sectors found for this track"


def test_ideal_lap_sums_best_sector_times(client, db_session):
    player = Player(name="Ideal Driver")
    db_session.add(player)
    db_session.flush()

    session = Session(player_id=player.id, track_name="Spa", car_name="GT3")
    db_session.add(session)
    db_session.flush()

    lap1 = Lap(session_id=session.id, lap_number=1, lap_time=90.0)
    lap2 = Lap(session_id=session.id, lap_number=2, lap_time=88.0)
    invalid_lap = Lap(session_id=session.id, lap_number=3, lap_time=0.0)
    db_session.add_all([lap1, lap2, invalid_lap])
    db_session.flush()

    db_session.add_all(
        [
            Sector(lap_id=lap1.id, sector_number=1, sector_time=30.0),
            Sector(lap_id=lap1.id, sector_number=2, sector_time=30.0),
            Sector(lap_id=lap1.id, sector_number=3, sector_time=30.0),
            Sector(lap_id=lap1.id, sector_number=4, sector_time=0.0),
            Sector(lap_id=lap2.id, sector_number=1, sector_time=29.0),
            Sector(lap_id=lap2.id, sector_number=2, sector_time=31.0),
            Sector(lap_id=lap2.id, sector_number=3, sector_time=30.5),
            Sector(lap_id=invalid_lap.id, sector_number=1, sector_time=10.0),
        ]
    )
    db_session.commit()

    response = client.get(f"/api/v1/players/{player.id}/ideal_lap?track_name=Spa")

    assert response.status_code == 200
    assert response.json() == {
        "ideal_lap_time": 89.0,
        "sectors": [
            {"sector_number": 1, "best_time": 29.0},
            {"sector_number": 2, "best_time": 30.0},
            {"sector_number": 3, "best_time": 30.0},
        ],
    }


def test_lap_delta_returns_404_when_telemetry_missing(client):
    response = client.get("/api/v1/laps/1/delta?reference_lap_id=2")

    assert response.status_code == 404
    assert response.json()["detail"] == "Telemetry not found for one or both laps"


def test_lap_delta_computes_time_difference(client, db_session):
    cur_lap = _seed_lap(db_session, lap_time=90.0)
    ref_lap = _seed_lap(db_session, lap_time=100.0)
    _add_telemetry(db_session, cur_lap.id, [(0.0, 0.0), (45.0, 0.5), (90.0, 1.0)])
    _add_telemetry(db_session, ref_lap.id, [(0.0, 0.0), (50.0, 0.5), (100.0, 1.0)])
    db_session.commit()

    response = client.get(f"/api/v1/laps/{cur_lap.id}/delta?reference_lap_id={ref_lap.id}")

    assert response.status_code == 200
    data = response.json()
    assert [point["lap_dist_pct"] for point in data] == [0.0, 0.5, 1.0]
    assert data[0]["delta"] == pytest.approx(0.0)
    assert data[1]["delta"] == pytest.approx(-5.0)
    assert data[2]["delta"] == pytest.approx(-10.0)


# ---------------------------------------------------------------------------
# Players history and system info
# ---------------------------------------------------------------------------


def test_players_history_paginates(client, db_session):
    for index in range(3):
        db_session.add(Player(name=f"Driver {index}"))
    db_session.commit()

    response = client.get("/api/v1/players_history?skip=1&limit=1")

    assert response.status_code == 200
    data = response.json()
    assert len(data) == 1
    assert data[0]["name"] == "Driver 1"


def test_system_info_reports_last_upload_and_auth_flag(client, db_session, monkeypatch):
    monkeypatch.setattr(settings, "api_key", None)

    player = Player(name="Test Driver")
    db_session.add(player)
    db_session.flush()

    session = Session(player_id=player.id, track_name="Spa", car_name="GT3")
    db_session.add(session)
    db_session.flush()
    db_session.add_all(
        [
            Lap(session_id=session.id, lap_number=1, lap_time=90.0),
            Lap(session_id=session.id, lap_number=2, lap_time=89.0),
        ]
    )
    db_session.commit()

    response = client.get("/api/v1/system_info")

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["auth_enabled"] is False
    assert data["total_players"] == 1
    assert data["total_sessions"] == 1
    assert data["total_laps"] == 2
    assert data["last_upload"]["session_id"] == session.id
    assert data["last_upload"]["track_name"] == "Spa"
    assert data["last_upload"]["player_name"] == "Test Driver"
    assert data["last_upload"]["total_laps"] == 2
    assert data["last_upload"]["created_at"] is not None

    monkeypatch.setattr(settings, "api_key", "secret-key")
    response = client.get("/api/v1/system_info")
    assert response.status_code == 200
    assert response.json()["auth_enabled"] is True


# ---------------------------------------------------------------------------
# Delete session (admin only)
# ---------------------------------------------------------------------------


def _auth_headers(role: str = "admin", username: str = "admin") -> dict[str, str]:
    token = create_access_token({"sub": username, "role": role})
    return {"Authorization": f"Bearer {token}"}


def test_delete_session_requires_admin_token(client, db_session):
    lap = _seed_lap(db_session)
    db_session.commit()

    response = client.delete(f"/api/v1/sessions/{lap.session_id}")
    assert response.status_code == 401
    assert response.json()["detail"] == "Authentication required"

    response = client.delete(
        f"/api/v1/sessions/{lap.session_id}", headers=_auth_headers(role="driver")
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "Admin privileges required"


def test_delete_session_returns_404_when_missing(client):
    response = client.delete("/api/v1/sessions/999", headers=_auth_headers())

    assert response.status_code == 404
    assert response.json()["detail"] == "Session not found"


def test_delete_session_keeps_player_when_other_sessions_remain(client, db_session):
    player = Player(name="Multi Session Driver")
    db_session.add(player)
    db_session.flush()

    session1 = Session(player_id=player.id, track_name="Spa", car_name="GT3")
    session2 = Session(player_id=player.id, track_name="Monza", car_name="GT3")
    db_session.add_all([session1, session2])
    db_session.flush()
    session1_id = session1.id
    db_session.add(Lap(session_id=session1_id, lap_number=1, lap_time=90.0))
    db_session.add(Lap(session_id=session2.id, lap_number=1, lap_time=80.0))
    db_session.commit()

    response = client.delete(f"/api/v1/sessions/{session1_id}", headers=_auth_headers())

    assert response.status_code == 200
    assert response.json() == {"status": "deleted", "session_id": session1_id}
    db_session.expire_all()
    assert db_session.query(Session).count() == 1
    assert db_session.query(Player).count() == 1


def test_delete_last_session_also_deletes_player(client, db_session):
    lap = _seed_lap(db_session)
    session_id = lap.session_id
    db_session.commit()

    response = client.delete(f"/api/v1/sessions/{session_id}", headers=_auth_headers())

    assert response.status_code == 200
    assert response.json() == {"status": "deleted", "session_id": session_id}
    db_session.expire_all()
    assert db_session.query(Session).count() == 0
    assert db_session.query(Player).count() == 0
