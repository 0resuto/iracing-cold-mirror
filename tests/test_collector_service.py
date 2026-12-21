import json

import pytest
from websockets.exceptions import WebSocketException

from telemetry.collector import service as service_module

EXPECTED_PAYLOAD_KEYS = {
    "track_id",
    "track_name",
    "player_name",
    "car_name",
    "lap_number",
    "speed",
    "rpm",
    "gear",
    "throttle",
    "brake",
    "wheel_angle",
    "session_time",
    "lap_dist_pct",
    "lat",
    "lon",
    "lat_accel",
    "long_accel",
    "yaw_rate",
    "yaw",
    "yaw_north",
    "velocity_x",
    "velocity_z",
    "slip_angle",
    "car_left_right",
    "lf_speed",
    "rf_speed",
    "lr_speed",
    "rr_speed",
    "abs_active",
    "tc_active",
    "wheel_lock",
    "clutch",
    "shift_indicator_pct",
    "fuel_level",
    "fuel_use_per_hour",
    "fuel_level_pct",
    "air_temp",
    "track_temp",
    "wind_vel",
    "wind_dir",
    "skies",
    "on_pit_road",
    "pit_sv_flags",
    "pit_sv_fuel",
    "session_flags",
    "session_time_remain",
    "session_laps_remain",
    "player_car_idx",
    "session_best_lap_time",
    "lap_delta_to_best_lap",
    "lap_delta_to_best_lap_ok",
    "lap_delta_to_session_best_lap",
    "lap_delta_to_session_best_lap_ok",
    "lap_delta_to_optimal_lap",
    "lap_delta_to_optimal_lap_ok",
    "lap_delta_to_session_optimal_lap",
    "lap_delta_to_session_optimal_lap_ok",
    "lap_delta_to_session_last_lap",
    "lap_delta_to_session_last_lap_ok",
    "lap_delta_to_all_time_best_lap",
    "lap_delta_to_all_time_best_lap_ok",
    "lap_delta_to_all_time_optimal_lap",
    "lap_delta_to_all_time_optimal_lap_ok",
    "lap_current_lap_time",
    "lap_best_lap_time",
    "lap_last_lap_time",
    "lap_optimal_lap_time",
    "session_optimal_lap_time",
    "all_time_best_lap_time",
    "all_time_optimal_lap_time",
    "grid",
}


class FakeWS:
    def __init__(self, send_error=None):
        self.sent = []
        self.send_error = send_error

    def send(self, payload):
        if self.send_error is not None:
            error = self.send_error
            self.send_error = None
            raise error
        assert isinstance(payload, str)
        self.sent.append(json.loads(payload))


class FakeConnection:
    def __init__(self, ws):
        self.ws = ws

    def __enter__(self):
        return self.ws

    def __exit__(self, exc_type, exc, tb):
        return False


class FakeConnect:
    def __init__(self, ws_factory=None, errors=None):
        self.calls = []
        self.ws_list = []
        self.errors = list(errors or [])
        self.ws_factory = ws_factory or FakeWS

    def __call__(self, url, additional_headers=None):
        self.calls.append({"url": url, "additional_headers": additional_headers})
        if self.errors:
            raise self.errors.pop(0)
        ws = self.ws_factory()
        self.ws_list.append(ws)
        return FakeConnection(ws)


class FakeReader:
    def __init__(self, frames=(), **metadata):
        self._frames = iter(frames)
        for key, value in metadata.items():
            setattr(self, key, value)

    def read(self):
        return next(self._frames, None)


@pytest.fixture
def configure(monkeypatch):
    def _configure(server_url="http://localhost:8000", api_key=None):
        monkeypatch.setattr(service_module.settings, "server_url", server_url)
        monkeypatch.setattr(service_module.settings, "api_key", api_key)

    return _configure


def full_frame():
    return {
        "speed": 108.0,
        "rpm": 6500.0,
        "gear": 4,
        "throttle": 0.75,
        "brake": 0.0,
        "wheel_angle": 0.12,
        "session_time": 10.0,
        "lap_dist_pct": 0.9,
        "g_lat": 1.0,
        "g_lon": -0.5,
        "yaw": 1.2,
        "yaw_north": 0.1,
        "yaw_rate": 0.05,
        "vx": 30.0,
        "vz": 0.5,
        "slip_angle": 5.7,
        "car_left_right": 0,
        "lf_speed": 104.4,
        "rf_speed": 108.0,
        "lr_speed": 111.6,
        "rr_speed": 115.2,
        "abs_active": False,
        "tc_active": False,
        "wheel_lock": False,
        "clutch": 0.1,
        "shift_indicator_pct": 0.8,
        "fuel_level": 45.0,
        "fuel_use_per_hour": 3.2,
        "fuel_level_pct": 0.65,
        "air_temp": 22.0,
        "track_temp": 31.0,
        "wind_vel": 4.0,
        "wind_dir": 1.5,
        "skies": 1,
        "on_pit_road": False,
        "pit_sv_flags": 0,
        "pit_sv_fuel": 45.0,
        "session_flags": 4,
        "session_time_remain": 900.0,
        "session_laps_remain": 12,
        "player_car_idx": 7,
        "session_best_lap_time": 90.5,
        "lap_delta_to_best_lap": 0.5,
        "lap_delta_to_best_lap_ok": True,
        "lap_delta_to_session_best_lap": -0.25,
        "lap_delta_to_session_best_lap_ok": True,
        "lap_delta_to_optimal_lap": 0.1,
        "lap_delta_to_optimal_lap_ok": True,
        "lap_delta_to_session_optimal_lap": 0.2,
        "lap_delta_to_session_optimal_lap_ok": True,
        "lap_delta_to_session_last_lap": -0.1,
        "lap_delta_to_session_last_lap_ok": True,
        "lap_delta_to_all_time_best_lap": 0.3,
        "lap_delta_to_all_time_best_lap_ok": False,
        "lap_delta_to_all_time_optimal_lap": 0.4,
        "lap_delta_to_all_time_optimal_lap_ok": True,
        "lap_current_lap_time": 12.3,
        "lap_best_lap_time": 90.1,
        "lap_last_lap_time": 90.2,
        "lap_optimal_lap_time": 89.9,
        "session_optimal_lap_time": 88.8,
        "all_time_best_lap_time": 90.0,
        "all_time_optimal_lap_time": 89.5,
        "grid": {"1": {"Lap": 2}},
    }


def test_run_streams_frames_over_websocket(monkeypatch, configure, capsys):
    configure(server_url="http://localhost:8000", api_key=None)
    fake_connect = FakeConnect()
    monkeypatch.setattr(service_module, "connect", fake_connect)
    drivers = [{"CarIdx": 1, "UserName": "Bob"}]
    reader = FakeReader(
        [
            full_frame(),
            {"speed": 50.0, "session_time": 11.0, "lap_dist_pct": 0.1},
        ],
        track_id=42,
        track_name="Spa",
        player_name="Bob",
        car_name="GT3 Car",
        sectors=[
            {"SectorNum": 0, "SectorStartPct": 0.0},
            {"SectorNum": 1, "SectorStartPct": 0.3},
            {"SectorNum": 2, "SectorStartPct": 0.6},
        ],
        session_drivers=drivers,
    )

    service_module.run(reader)

    assert fake_connect.calls == [
        {
            "url": "ws://localhost:8000/api/v1/ws/telemetry/publish",
            "additional_headers": {},
        }
    ]
    ws = fake_connect.ws_list[0]
    assert len(ws.sent) == 2
    first, second = ws.sent
    assert set(first) == EXPECTED_PAYLOAD_KEYS | {"session_drivers"}
    assert set(second) == EXPECTED_PAYLOAD_KEYS

    assert first["track_id"] == 42
    assert first["track_name"] == "Spa"
    assert first["player_name"] == "Bob"
    assert first["car_name"] == "GT3 Car"
    assert first["lap_number"] == 1
    assert first["speed"] == 108.0
    assert first["rpm"] == 6500.0
    assert first["gear"] == 4
    assert first["throttle"] == 0.75
    assert first["brake"] == 0.0
    assert first["wheel_angle"] == 0.12
    assert first["session_time"] == 10.0
    assert first["lap_dist_pct"] == 0.9
    assert first["lat"] is None
    assert first["lon"] is None
    assert first["lat_accel"] == 1.0
    assert first["long_accel"] == -0.5
    assert first["yaw_rate"] == 0.05
    assert first["yaw"] == 1.2
    assert first["yaw_north"] == 0.1
    assert first["velocity_x"] == 30.0
    assert first["velocity_z"] == 0.5
    assert first["slip_angle"] == 5.7
    assert first["car_left_right"] == 0
    assert first["lf_speed"] == 104.4
    assert first["rf_speed"] == 108.0
    assert first["lr_speed"] == 111.6
    assert first["rr_speed"] == 115.2
    assert first["abs_active"] is False
    assert first["tc_active"] is False
    assert first["wheel_lock"] is False
    assert first["clutch"] == 0.1
    assert first["shift_indicator_pct"] == 0.8
    assert first["fuel_level"] == 45.0
    assert first["fuel_use_per_hour"] == 3.2
    assert first["fuel_level_pct"] == 0.65
    assert first["air_temp"] == 22.0
    assert first["track_temp"] == 31.0
    assert first["wind_vel"] == 4.0
    assert first["wind_dir"] == 1.5
    assert first["skies"] == 1
    assert first["on_pit_road"] is False
    assert first["pit_sv_flags"] == 0
    assert first["pit_sv_fuel"] == 45.0
    assert first["session_flags"] == 4
    assert first["session_time_remain"] == 900.0
    assert first["session_laps_remain"] == 12
    assert first["player_car_idx"] == 7
    assert first["session_best_lap_time"] == 90.5
    assert first["lap_delta_to_best_lap"] == 0.5
    assert first["lap_delta_to_best_lap_ok"] is True
    assert first["lap_delta_to_session_best_lap"] == -0.25
    assert first["lap_delta_to_session_best_lap_ok"] is True
    assert first["lap_delta_to_optimal_lap"] == 0.1
    assert first["lap_delta_to_optimal_lap_ok"] is True
    assert first["lap_delta_to_session_optimal_lap"] == 0.2
    assert first["lap_delta_to_session_optimal_lap_ok"] is True
    assert first["lap_delta_to_session_last_lap"] == -0.1
    assert first["lap_delta_to_session_last_lap_ok"] is True
    assert first["lap_delta_to_all_time_best_lap"] == 0.3
    assert first["lap_delta_to_all_time_best_lap_ok"] is False
    assert first["lap_delta_to_all_time_optimal_lap"] == 0.4
    assert first["lap_delta_to_all_time_optimal_lap_ok"] is True
    assert first["lap_current_lap_time"] == 12.3
    assert first["lap_best_lap_time"] == 90.1
    assert first["lap_last_lap_time"] == 90.2
    assert first["lap_optimal_lap_time"] == 89.9
    assert first["session_optimal_lap_time"] == 88.8
    assert first["all_time_best_lap_time"] == 90.0
    assert first["all_time_optimal_lap_time"] == 89.5
    assert first["grid"] == {"1": {"Lap": 2}}
    assert first["session_drivers"] == drivers

    assert second["track_id"] == 42
    assert second["track_name"] == "Spa"
    assert second["player_name"] == "Bob"
    assert second["car_name"] == "GT3 Car"
    assert second["lap_number"] == 2
    assert second["speed"] == 50.0
    assert second["session_time"] == 11.0
    assert second["lap_dist_pct"] == 0.1
    assert second["rpm"] == 0.0
    assert second["gear"] == 0
    assert second["throttle"] == 0.0
    assert second["wheel_angle"] == 0.0
    assert second["lat"] is None
    assert second["lat_accel"] is None
    assert second["abs_active"] is None
    assert second["wheel_lock"] is None
    assert second["clutch"] == 0.0
    assert second["fuel_level"] == 0.0
    assert second["on_pit_road"] is False
    assert second["session_best_lap_time"] == -1
    assert second["lap_delta_to_best_lap"] == 0.0
    assert second["lap_delta_to_best_lap_ok"] is True
    assert second["lap_delta_to_session_last_lap"] == 0.0
    assert second["lap_delta_to_session_last_lap_ok"] is True
    assert second["lap_current_lap_time"] == 0.0
    assert second["grid"] == {}
    assert "session_drivers" not in second

    assert capsys.readouterr().out == "."


@pytest.mark.parametrize(
    ("server_url", "api_key", "expected_url", "expected_headers"),
    [
        (
            "http://localhost:8000",
            None,
            "ws://localhost:8000/api/v1/ws/telemetry/publish",
            {},
        ),
        (
            "https://telemetry.example.com",
            "secret-key",
            "wss://telemetry.example.com/api/v1/ws/telemetry/publish",
            {"X-API-Key": "secret-key"},
        ),
        ("http://localhost:8000", "", "ws://localhost:8000/api/v1/ws/telemetry/publish", {}),
        ("http://localhost:8000", "   ", "ws://localhost:8000/api/v1/ws/telemetry/publish", {}),
    ],
)
def test_run_builds_websocket_url_and_api_key_header(
    monkeypatch, configure, server_url, api_key, expected_url, expected_headers
):
    configure(server_url=server_url, api_key=api_key)
    fake_connect = FakeConnect()
    monkeypatch.setattr(service_module, "connect", fake_connect)

    service_module.run(FakeReader())

    assert fake_connect.calls == [{"url": expected_url, "additional_headers": expected_headers}]


def test_run_fills_defaults_for_missing_reader_metadata_and_frame_keys(
    monkeypatch, configure, capsys
):
    configure()
    fake_connect = FakeConnect()
    monkeypatch.setattr(service_module, "connect", fake_connect)

    service_module.run(FakeReader([{}]))

    first = fake_connect.ws_list[0].sent[0]
    assert set(first) == EXPECTED_PAYLOAD_KEYS | {"session_drivers"}
    assert first["track_id"] is None
    assert first["track_name"] == "Unknown Track"
    assert first["player_name"] == "Unknown Player"
    assert first["car_name"] == "Unknown Car"
    assert first["lap_number"] == 1
    assert first["speed"] == 0.0
    assert first["rpm"] == 0.0
    assert first["gear"] == 0
    assert first["throttle"] == 0.0
    assert first["brake"] == 0.0
    assert first["wheel_angle"] == 0.0
    assert first["session_time"] == 0.0
    assert first["lap_dist_pct"] is None
    assert first["lat"] is None
    assert first["lon"] is None
    assert first["lat_accel"] is None
    assert first["long_accel"] is None
    assert first["yaw_rate"] is None
    assert first["yaw"] is None
    assert first["yaw_north"] is None
    assert first["velocity_x"] is None
    assert first["velocity_z"] is None
    assert first["slip_angle"] is None
    assert first["car_left_right"] is None
    assert first["lf_speed"] is None
    assert first["rf_speed"] is None
    assert first["lr_speed"] is None
    assert first["rr_speed"] is None
    assert first["abs_active"] is None
    assert first["tc_active"] is None
    assert first["wheel_lock"] is None
    assert first["clutch"] == 0.0
    assert first["shift_indicator_pct"] == 0.0
    assert first["fuel_level"] == 0.0
    assert first["fuel_use_per_hour"] == 0.0
    assert first["fuel_level_pct"] == 0.0
    assert first["air_temp"] == 0.0
    assert first["track_temp"] == 0.0
    assert first["wind_vel"] == 0.0
    assert first["wind_dir"] == 0.0
    assert first["skies"] == 0
    assert first["on_pit_road"] is False
    assert first["pit_sv_flags"] == 0
    assert first["pit_sv_fuel"] == 0.0
    assert first["session_flags"] == 0
    assert first["session_time_remain"] == 0.0
    assert first["session_laps_remain"] == 0
    assert first["player_car_idx"] is None
    assert first["session_best_lap_time"] == -1
    assert first["lap_delta_to_best_lap"] == 0.0
    assert first["lap_delta_to_best_lap_ok"] is True
    assert first["lap_delta_to_session_best_lap"] == 0.0
    assert first["lap_delta_to_session_best_lap_ok"] is True
    assert first["lap_delta_to_optimal_lap"] == 0.0
    assert first["lap_delta_to_optimal_lap_ok"] is True
    assert first["lap_delta_to_session_optimal_lap"] == 0.0
    assert first["lap_delta_to_session_optimal_lap_ok"] is True
    assert first["lap_delta_to_session_last_lap"] == 0.0
    assert first["lap_delta_to_session_last_lap_ok"] is True
    assert first["lap_delta_to_all_time_best_lap"] == 0.0
    assert first["lap_delta_to_all_time_best_lap_ok"] is True
    assert first["lap_delta_to_all_time_optimal_lap"] == 0.0
    assert first["lap_delta_to_all_time_optimal_lap_ok"] is True
    assert first["lap_current_lap_time"] == 0.0
    assert first["lap_best_lap_time"] == 0.0
    assert first["lap_last_lap_time"] == 0.0
    assert first["lap_optimal_lap_time"] == 0.0
    assert first["session_optimal_lap_time"] == 0.0
    assert first["all_time_best_lap_time"] == 0.0
    assert first["all_time_optimal_lap_time"] == 0.0
    assert first["grid"] == {}
    assert first["session_drivers"] == []
    assert capsys.readouterr().out == "."


@pytest.mark.parametrize(
    "error",
    [WebSocketException("closed"), ConnectionError("down"), TimeoutError("timeout")],
)
def test_run_reconnects_after_connection_error(monkeypatch, configure, error):
    configure()
    sleeps = []
    monkeypatch.setattr(service_module.time, "sleep", sleeps.append)
    fake_connect = FakeConnect(errors=[error])
    monkeypatch.setattr(service_module, "connect", fake_connect)

    service_module.run(FakeReader())

    assert len(fake_connect.calls) == 2
    assert sleeps == [2]
    assert fake_connect.ws_list[0].sent == []


def test_run_reconnects_when_send_fails_and_continues_streaming(monkeypatch, configure):
    configure()
    sleeps = []
    monkeypatch.setattr(service_module.time, "sleep", sleeps.append)
    sockets = [FakeWS(send_error=WebSocketException("send failed")), FakeWS()]
    fake_connect = FakeConnect(ws_factory=lambda: sockets.pop(0))
    monkeypatch.setattr(service_module, "connect", fake_connect)
    reader = FakeReader(
        [
            {"speed": 10.0, "lap_dist_pct": 0.5, "session_time": 1.0},
            {"speed": 20.0, "lap_dist_pct": 0.6, "session_time": 2.0},
        ],
        track_name="Spa",
    )

    service_module.run(reader)

    assert len(fake_connect.calls) == 2
    assert sleeps == [2]
    assert len(fake_connect.ws_list[1].sent) == 1
    payload = fake_connect.ws_list[1].sent[0]
    assert payload["speed"] == 20.0
    assert payload["track_name"] == "Spa"
    assert payload["session_time"] == 2.0


def test_run_stops_cleanly_on_keyboard_interrupt(monkeypatch, configure):
    configure()
    sleeps = []
    monkeypatch.setattr(service_module.time, "sleep", sleeps.append)
    fake_connect = FakeConnect(ws_factory=lambda: FakeWS(send_error=KeyboardInterrupt()))
    monkeypatch.setattr(service_module, "connect", fake_connect)

    service_module.run(FakeReader([{"speed": 10.0}]))

    assert len(fake_connect.calls) == 1
    assert sleeps == []


def test_run_resends_session_drivers_every_60_packets(monkeypatch, configure, capsys):
    configure()
    fake_connect = FakeConnect()
    monkeypatch.setattr(service_module, "connect", fake_connect)
    frames = [{"speed": float(i)} for i in range(61)]
    drivers = [{"CarIdx": 1, "UserName": "Bob"}]
    reader = FakeReader(frames, session_drivers=drivers)

    service_module.run(reader)

    sent = fake_connect.ws_list[0].sent
    assert len(sent) == 61
    assert sent[0]["session_drivers"] == drivers
    assert "session_drivers" not in sent[1]
    assert "session_drivers" not in sent[59]
    assert sent[60]["session_drivers"] == drivers
    assert capsys.readouterr().out == ".."
