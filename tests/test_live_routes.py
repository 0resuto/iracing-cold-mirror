import json
import threading
from types import SimpleNamespace

from telemetry.api.routes import live
from telemetry.config import settings


class FakePubSub:
    def __init__(self, messages):
        self.messages = messages
        self.subscribed: list[str] = []
        self.unsubscribed: list[str] = []
        self.closed = False
        self.unsubscribe_error: Exception | None = None

    async def subscribe(self, channel: str) -> None:
        self.subscribed.append(channel)

    async def listen(self):
        for message in self.messages:
            yield message

    async def unsubscribe(self, channel: str) -> None:
        self.unsubscribed.append(channel)
        if self.unsubscribe_error is not None:
            raise self.unsubscribe_error

    async def close(self) -> None:
        self.closed = True


class FakeLiveRedis:
    def __init__(self, snapshot=None, get_error=None, messages=None):
        self.snapshot = snapshot
        self.get_error = get_error
        self.get_calls: list[str] = []
        self.pubsub_obj = FakePubSub(messages or [])

    async def get(self, key: str):
        self.get_calls.append(key)
        if self.get_error is not None:
            raise self.get_error
        return self.snapshot

    def pubsub(self) -> FakePubSub:
        return self.pubsub_obj


class FakePublishRedis:
    def __init__(self, publish_failures: int = 0, expected_publishes: int = 1):
        self.set_calls: list[tuple[str, str]] = []
        self.publish_calls: list[tuple[str, str]] = []
        self.publish_failures = publish_failures
        self.expected_publishes = expected_publishes
        self.processed = threading.Event()

    async def set(self, key: str, value: str) -> None:
        self.set_calls.append((key, value))

    async def publish(self, channel: str, value: str) -> None:
        self.publish_calls.append((channel, value))
        if len(self.publish_calls) >= self.expected_publishes:
            self.processed.set()
        if self.publish_failures > 0:
            self.publish_failures -= 1
            raise RuntimeError("redis publish failed")


# ---------------------------------------------------------------------------
# Live telemetry subscriber WebSocket
# ---------------------------------------------------------------------------


def test_live_websocket_sends_snapshot_and_streamed_messages(client, monkeypatch):
    snapshot = '{"speed": 210, "gear": 5}'
    streamed = json.dumps({"speed": 215, "gear": 5})
    fake_redis = FakeLiveRedis(
        snapshot=snapshot.encode("utf-8"),
        messages=[
            {"type": "subscribe", "data": "ignored"},
            {"type": "message", "data": streamed},
        ],
    )
    monkeypatch.setattr(live, "redis_client", fake_redis)

    with client.websocket_connect("/api/v1/ws/telemetry/live") as websocket:
        assert websocket.receive_text() == snapshot
        assert websocket.receive_text() == streamed

    assert fake_redis.get_calls == ["telemetry:latest"]
    assert fake_redis.pubsub_obj.subscribed == ["telemetry:stream"]
    assert fake_redis.pubsub_obj.unsubscribed == ["telemetry:stream"]
    assert fake_redis.pubsub_obj.closed is True


def test_live_websocket_continues_when_snapshot_fetch_fails(client, monkeypatch, caplog):
    fake_redis = FakeLiveRedis(
        get_error=RuntimeError("redis down"),
        messages=[{"type": "message", "data": "fresh"}],
    )
    monkeypatch.setattr(live, "redis_client", fake_redis)

    with (
        caplog.at_level("WARNING", logger=live.logger.name),
        client.websocket_connect("/api/v1/ws/telemetry/live") as websocket,
    ):
        assert websocket.receive_text() == "fresh"

    assert "Could not fetch initial snapshot" in caplog.text
    assert fake_redis.pubsub_obj.subscribed == ["telemetry:stream"]
    assert fake_redis.pubsub_obj.unsubscribed == ["telemetry:stream"]
    assert fake_redis.pubsub_obj.closed is True


def test_live_websocket_closes_pubsub_when_unsubscribe_fails(client, monkeypatch):
    fake_redis = FakeLiveRedis(
        snapshot=None,
        messages=[{"type": "message", "data": "tick"}],
    )
    fake_redis.pubsub_obj.unsubscribe_error = RuntimeError("unsubscribe failed")
    monkeypatch.setattr(live, "redis_client", fake_redis)

    with client.websocket_connect("/api/v1/ws/telemetry/live") as websocket:
        assert websocket.receive_text() == "tick"

    assert fake_redis.pubsub_obj.unsubscribed == ["telemetry:stream"]
    assert fake_redis.pubsub_obj.closed is True


# ---------------------------------------------------------------------------
# Telemetry publisher WebSocket
# ---------------------------------------------------------------------------


def _configure_publish_key(monkeypatch):
    monkeypatch.setattr(settings, "env", "development")
    monkeypatch.setattr(settings, "api_key", "test-key")


def test_publish_websocket_stores_and_publishes_telemetry(client, monkeypatch):
    _configure_publish_key(monkeypatch)
    fake_redis = FakePublishRedis(expected_publishes=1)
    monkeypatch.setattr(live, "redis_client", fake_redis)
    payload = json.dumps({"speed": 180, "gear": 4})

    with client.websocket_connect(
        "/api/v1/ws/telemetry/publish", headers={"X-API-Key": "test-key"}
    ) as websocket:
        websocket.send_text(payload)
        assert fake_redis.processed.wait(timeout=2.0)

    assert fake_redis.set_calls == [("telemetry:latest", payload)]
    assert fake_redis.publish_calls == [("telemetry:stream", payload)]


def test_publish_websocket_logs_redis_error_and_continues(client, monkeypatch, caplog):
    _configure_publish_key(monkeypatch)
    fake_redis = FakePublishRedis(publish_failures=1, expected_publishes=2)
    monkeypatch.setattr(live, "redis_client", fake_redis)

    sleep_calls: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        sleep_calls.append(seconds)

    monkeypatch.setattr(live, "asyncio", SimpleNamespace(sleep=fake_sleep))

    first = json.dumps({"speed": 100})
    second = json.dumps({"speed": 110})
    with (
        caplog.at_level("ERROR", logger=live.logger.name),
        client.websocket_connect(
            "/api/v1/ws/telemetry/publish", headers={"X-API-Key": "test-key"}
        ) as websocket,
    ):
        websocket.send_text(first)
        websocket.send_text(second)
        assert fake_redis.processed.wait(timeout=2.0)

    assert fake_redis.set_calls == [
        ("telemetry:latest", first),
        ("telemetry:latest", second),
    ]
    assert fake_redis.publish_calls == [
        ("telemetry:stream", first),
        ("telemetry:stream", second),
    ]
    assert sleep_calls == [0.5]
    assert "Error publishing data" in caplog.text


def test_publish_websocket_logs_unexpected_receive_error(client, monkeypatch, caplog):
    _configure_publish_key(monkeypatch)
    monkeypatch.setattr(live, "redis_client", FakePublishRedis())

    async def broken_receive_text(self):
        raise RuntimeError("socket broke")

    monkeypatch.setattr(live.WebSocket, "receive_text", broken_receive_text)

    with (
        caplog.at_level("ERROR", logger=live.logger.name),
        client.websocket_connect("/api/v1/ws/telemetry/publish", headers={"X-API-Key": "test-key"}),
    ):
        pass

    assert "Publisher error" in caplog.text
