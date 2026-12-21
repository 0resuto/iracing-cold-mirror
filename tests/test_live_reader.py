import logging
import math

import pytest

from telemetry.collector import live_reader as live_reader_module
from telemetry.collector.live_reader import IRacingLiveReader

EXPECTED_SNAPSHOT_KEYS = {
    "speed",
    "rpm",
    "gear",
    "throttle",
    "brake",
    "clutch",
    "wheel_angle",
    "shift_indicator_pct",
    "track_id",
    "session_time",
    "lap",
    "lap_dist_pct",
    "lap_number",
    "player_car_idx",
    "lat",
    "lon",
    "yaw",
    "yaw_north",
    "yaw_rate",
    "vx",
    "vy",
    "vz",
    "g_lat",
    "g_lon",
    "lf_speed",
    "rf_speed",
    "lr_speed",
    "rr_speed",
    "slip_angle",
    "car_left_right",
    "abs_active",
    "tc_active",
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
    "wheel_lock",
    "grid",
}

EXPECTED_GRID_KEYS = {
    "Lap",
    "LapCompleted",
    "LapDistPct",
    "TrackSurface",
    "OnPitRoad",
    "Position",
    "ClassPosition",
    "Gate",
    "SessionFlags",
    "F2Time",
    "EstTime",
    "LastLapTime",
    "BestLapTime",
    "Steer",
    "RPM",
    "Gear",
    "TireCompound",
    "QualTireCompound",
    "PaceLine",
    "PaceRow",
    "PaceFlags",
}

SNAPSHOT_VALUES = {
    "Speed": 30.0,
    "VelocityX": 30.0,
    "VelocityY": 3.0,
    "VelocityZ": 0.5,
    "RPM": 6500.0,
    "Gear": 4.0,
    "Throttle": 0.75,
    "Brake": 0.0,
    "Clutch": 0.1,
    "SteeringWheelAngle": 0.12,
    "ShiftIndicatorPct": 0.8,
    "SessionTime": 123.4,
    "Lap": 5.0,
    "LapDistPct": 0.33,
    "Lat": 35.1,
    "Lon": -80.2,
    "Yaw": 1.2,
    "YawNorth": 0.1,
    "YawRate": 0.05,
    "LatAccel": 9.81,
    "LongAccel": -4.905,
    "LFspeed": 29.0,
    "RFspeed": 30.0,
    "LRspeed": 31.0,
    "RRspeed": 32.0,
    "CarLeftRight": 0,
    "FuelLevel": 45.0,
    "FuelUsePerHour": 3.2,
    "FuelLevelPct": 0.65,
    "AirTemp": 22.0,
    "TrackTemp": 31.0,
    "WindVel": 4.0,
    "WindDir": 1.5,
    "Skies": 1.0,
    "OnPitRoad": False,
    "PitSvFlags": 0.0,
    "PitSvFuel": 45.0,
    "SessionFlags": 4.0,
    "SessionTimeRemain": 900.0,
    "SessionLapsRemainEx": 12.0,
    "SessionFastestTime": 90.5,
    "LapDeltaToBestLap": 0.5,
    "LapDeltaToBestLap_OK": 0.0,
    "LapDeltaToSessionBestLap": -0.25,
    "LapDeltaToSessionBestLap_OK": 1.0,
    "LapDeltaToOptimalLap": 0.1,
    "LapDeltaToOptimalLap_OK": True,
    "LapDeltaToSessionOptimalLap": 0.2,
    "LapDeltaToSessionOptimalLap_OK": True,
    "LapDeltaToSessionLastlLap": -0.1,
    "LapDeltaToSessionLastlLap_OK": 1.0,
    "LapDeltaToAllTimeBestLap": 0.3,
    "LapDeltaToAllTimeBestLap_OK": False,
    "LapDeltaToAllTimeOptimalLap": 0.4,
    "LapDeltaToAllTimeOptimalLap_OK": True,
    "LapCurrentLapTime": 12.3,
    "LapBestLapTime": 90.1,
    "LapLastLapTime": 90.2,
    "LapOptimalLapTime": 89.9,
    "SessionOptimalLapTime": 88.8,
    "AllTimeBestLapTime": 90.0,
    "AllTimeOptimalLapTime": 89.5,
    "CarIdxLap": [0, 2, 3, 4],
    "CarIdxLapCompleted": [0, 1, 2, 3],
    "CarIdxLapDistPct": [0.0, 0.25, 0.5, 0.75],
    "CarIdxTrackSurface": [-1, 1, 3, 0],
    "CarIdxOnPitRoad": [False, False, True, False],
    "CarIdxPosition": [0, 2, 1, 3],
    "CarIdxClassPosition": [0, 1, 1, 2],
    "CarIdxGate": [0, 1, 2, 3],
    "CarIdxSessionFlags": [0, 0, 0, 0],
    "CarIdxF2Time": [0.0, 1.5, 0.0, 3.2],
    "CarIdxEstTime": [0.0, 0.5, 0.4, 1.0],
    "CarIdxLastLapTime": [0.0, 90.0, 89.5, 91.0],
    "CarIdxBestLapTime": [0.0, 89.9, 89.0, 90.5],
    "CarIdxSteer": [0.0, 0.1],
    "CarIdxRPM": [0, 6000, 6200, 5800],
    "CarIdxGear": [0, 4, 4, 3],
    "CarIdxTireCompound": [0, 1, 1, 0],
    "CarIdxQualTireCompound": [0, 0, 0, 0],
    "CarIdxPaceLine": [0, 0, 1, 1],
    "CarIdxPaceRow": [0, 0, 0, 1],
    "CarIdxPaceFlags": [0, 0, 0, 0],
}


class DictIR:
    def __init__(self, values):
        self.values = values

    def __getitem__(self, key):
        return self.values.get(key)


class RecordingIR:
    def __init__(self, values):
        self.values = values
        self.read_keys = []

    def __getitem__(self, key):
        self.read_keys.append(key)
        return self.values[key]


class RaisingIR:
    def __init__(self):
        self.read_keys = []

    def __getitem__(self, key):
        self.read_keys.append(key)
        raise RuntimeError(f"cannot read {key}")


class FakeLiveIR:
    def __init__(self, values=None, fail_startup=0, fail_freeze=0):
        self.values = values or {}
        self.is_initialized = False
        self.is_connected = False
        self.var_headers_names = list(self.values)
        self.fail_startup = fail_startup
        self.fail_freeze = fail_freeze
        self.startup_calls = 0
        self.shutdown_calls = 0
        self.freeze_calls = 0
        self.unfreeze_calls = 0

    def startup(self):
        self.startup_calls += 1
        if self.startup_calls <= self.fail_startup:
            raise RuntimeError("iRacing not ready")
        self.is_initialized = True
        self.is_connected = True
        return True

    def shutdown(self):
        self.shutdown_calls += 1
        self.is_initialized = False
        self.is_connected = False

    def freeze_var_buffer_latest(self):
        self.freeze_calls += 1
        if self.fail_freeze > 0:
            self.fail_freeze -= 1
            raise RuntimeError("freeze failed")

    def unfreeze_var_buffer_latest(self):
        self.unfreeze_calls += 1

    def __getitem__(self, key):
        return self.values.get(key)


class TickSequenceIR(FakeLiveIR):
    def __init__(self, ticks, values):
        super().__init__(values=values)
        self._ticks = iter(ticks)
        self.is_initialized = True
        self.is_connected = True

    def __getitem__(self, key):
        if key == "SessionTick":
            return next(self._ticks)
        return super().__getitem__(key)


def make_reader(ir=None, names=None):
    reader = object.__new__(IRacingLiveReader)
    reader.reconnect_interval = 0.01
    reader.ir = ir
    reader.names = list(names) if names is not None else []
    reader.player_name = "Unknown Player"
    reader.track_name = "Unknown Track"
    reader.track_id = 165
    reader.track_length = None
    reader.sectors = []
    reader._last_session_tick = None
    return reader


def make_driver(car_idx, user_name, **overrides):
    driver = {
        "CarIdx": car_idx,
        "UserName": user_name,
        "CarNumber": f"0{car_idx + 1}",
        "CarClassID": 10,
        "CarClassShortName": "GT3",
        "CarScreenName": f"Car {car_idx}",
        "CarScreenNameShort": f"C{car_idx}",
        "TeamName": f"Team {car_idx}",
        "IRating": 2000 + car_idx,
        "LicLevel": 15,
        "LicSubLevel": 300,
        "LicString": "A 3.00",
        "LicColor": "#ff0000",
        "StartingPosition": car_idx + 1,
        "IsSpectator": 0,
        "CarIsPaceCar": 0,
        "CarPath": f"carpath{car_idx}",
        "CarID": 100 + car_idx,
        "CarClassRelSpeed": 0,
        "CarClassEstLapTime": 140.0,
        "CarClassMaxFuelPct": 0.95,
        "CarClassWeightPenalty": 0.0,
        "CarClassPowerAdjust": 0.0,
        "CarClassDryTireSetLimit": "12",
        "CarClassColor": 16711680,
    }
    driver.update(overrides)
    return driver


def session_metadata():
    pace_car = make_driver(0, "Alice", IsPaceCar=1)
    del pace_car["CarIsPaceCar"]
    return {
        "WeekendInfo": {"TrackName": "Spa", "TrackID": 42, "TrackLength": "5.79 km"},
        "DriverInfo": {
            "DriverCarIdx": 2,
            "Drivers": [
                pace_car,
                make_driver(1, "Bob"),
                make_driver(2, "Carol", CarScreenName="LMP2 Car C", CarClassShortName="LMP2"),
                make_driver(3, "Dave", CarScreenName="GT3 Car D"),
            ],
        },
        "SplitTimeInfo": {
            "Sectors": [
                {"SectorNum": 0, "SectorStartPct": 0.0},
                {"SectorNum": 1, "SectorStartPct": 0.5},
            ]
        },
    }


# --- _get_val ---


def test_get_val_returns_present_value():
    ir = RecordingIR({"Speed": 12.5})
    reader = make_reader(ir=ir, names=["Speed"])

    assert reader._get_val("Speed") == 12.5
    assert ir.read_keys == ["Speed"]


@pytest.mark.parametrize("value", [0.0, False, [], "", 0])
def test_get_val_preserves_falsy_values(value):
    reader = make_reader(ir=RecordingIR({"X": value}), names=["X"])

    result = reader._get_val("X", "default")

    assert result == value
    assert type(result) is type(value)


def test_get_val_missing_name_returns_default_without_reading_ir():
    ir = RecordingIR({"Speed": 1.0})
    reader = make_reader(ir=ir, names=[])

    assert reader._get_val("Speed", 3.5) == 3.5
    assert ir.read_keys == []


def test_get_val_returns_default_when_ir_raises():
    reader = make_reader(ir=RaisingIR(), names=["Bad"])

    assert reader._get_val("Bad", 2.5) == 2.5


def test_get_val_returns_default_when_value_is_none():
    reader = make_reader(ir=RecordingIR({"X": None}), names=["X"])

    assert reader._get_val("X", -1) == -1
    assert reader._get_val("X") == 0.0


# --- _refresh_session_metadata ---


def test_refresh_session_metadata_populates_fields():
    reader = make_reader(ir=DictIR(session_metadata()))

    reader._refresh_session_metadata()

    assert reader.track_name == "Spa"
    assert reader.track_id == 42
    assert reader.track_length == 5790
    assert reader.sectors == [
        {"SectorNum": 0, "SectorStartPct": 0.0},
        {"SectorNum": 1, "SectorStartPct": 0.5},
    ]
    assert reader.player_name == "Carol"
    assert reader.car_name == "LMP2 Car C"
    assert reader._driver_car_idx == 2
    assert [driver["CarIdx"] for driver in reader.session_drivers] == [0, 1, 2, 3]
    assert reader.session_drivers[0]["IsPaceCar"] == 1
    assert reader.session_drivers[1]["IsPaceCar"] == 0
    assert reader.session_drivers[2]["CarClassShortName"] == "LMP2"
    assert reader.session_drivers[2]["CarScreenName"] == "LMP2 Car C"
    assert reader.session_drivers[2]["CarScreenNameShort"] == "C2"


@pytest.mark.parametrize(
    ("overrides", "expected_car_name"),
    [
        ({"CarScreenName": None}, "LMP2"),
        ({"CarScreenName": None, "CarClassShortName": None}, "Unknown Car"),
    ],
)
def test_refresh_session_metadata_car_name_fallbacks(overrides, expected_car_name):
    data = session_metadata()
    data["DriverInfo"]["Drivers"][2].update(overrides)
    reader = make_reader(ir=DictIR(data))

    reader._refresh_session_metadata()

    assert reader.car_name == expected_car_name


@pytest.mark.parametrize("raw_length", ["N/A", None, ""])
def test_refresh_session_metadata_malformed_track_length_becomes_none(raw_length):
    data = session_metadata()
    data["WeekendInfo"]["TrackLength"] = raw_length
    reader = make_reader(ir=DictIR(data))

    reader._refresh_session_metadata()

    assert reader.track_length is None
    assert reader.track_name == "Spa"


def test_refresh_session_metadata_missing_sections_keeps_defaults():
    reader = make_reader(ir=DictIR({}))
    reader.track_id = 99

    reader._refresh_session_metadata()

    assert reader.track_name == "Unknown Track"
    assert reader.track_id == 99
    assert reader.track_length is None
    assert reader.sectors == []
    assert reader.session_drivers == []
    assert reader.player_name == "Unknown Player"


def test_refresh_session_metadata_error_logs_and_keeps_state(caplog):
    reader = make_reader(ir=RaisingIR())
    reader.track_name = "Existing Track"

    with caplog.at_level(logging.WARNING, logger="telemetry.collector.live_reader"):
        reader._refresh_session_metadata()

    assert "Could not read iRacing session metadata" in caplog.text
    assert reader.track_name == "Existing Track"
    assert reader.player_name == "Unknown Player"
    assert not hasattr(reader, "session_drivers")


# --- _read_snapshot ---


def test_read_snapshot_full_payload():
    reader = make_reader(ir=DictIR(SNAPSHOT_VALUES), names=list(SNAPSHOT_VALUES))
    reader.track_id = 42
    reader._driver_car_idx = 7

    data = reader._read_snapshot()

    assert set(data) == EXPECTED_SNAPSHOT_KEYS
    assert data["speed"] == pytest.approx(108.0)
    assert data["rpm"] == 6500.0
    assert data["gear"] == 4
    assert data["throttle"] == 0.75
    assert data["brake"] == 0.0
    assert data["clutch"] == 0.1
    assert data["wheel_angle"] == 0.12
    assert data["shift_indicator_pct"] == 0.8
    assert data["track_id"] == 42
    assert data["session_time"] == 123.4
    assert data["lap"] == 5
    assert data["lap_number"] == 5
    assert data["lap_dist_pct"] == 0.33
    assert data["player_car_idx"] == 7
    assert data["lat"] == 35.1
    assert data["lon"] == -80.2
    assert data["yaw"] == 1.2
    assert data["yaw_north"] == 0.1
    assert data["yaw_rate"] == 0.05
    assert data["vx"] == 30.0
    assert data["vy"] == 3.0
    assert data["vz"] == 0.5
    assert data["g_lat"] == pytest.approx(1.0)
    assert data["g_lon"] == pytest.approx(-0.5)
    assert data["lf_speed"] == pytest.approx(29.0 * 3.6)
    assert data["rf_speed"] == pytest.approx(30.0 * 3.6)
    assert data["lr_speed"] == pytest.approx(31.0 * 3.6)
    assert data["rr_speed"] == pytest.approx(32.0 * 3.6)
    assert data["slip_angle"] == pytest.approx(math.degrees(math.atan2(3.0, 30.0)))
    assert data["car_left_right"] == 0
    assert data["abs_active"] is False
    assert data["tc_active"] is False
    assert data["wheel_lock"] is False

    assert data["fuel_level"] == 45.0
    assert data["fuel_use_per_hour"] == 3.2
    assert data["fuel_level_pct"] == 0.65
    assert data["air_temp"] == 22.0
    assert data["track_temp"] == 31.0
    assert data["wind_vel"] == 4.0
    assert data["wind_dir"] == 1.5
    assert data["skies"] == 1
    assert isinstance(data["skies"], int)
    assert data["on_pit_road"] is False
    assert data["pit_sv_flags"] == 0
    assert isinstance(data["pit_sv_flags"], int)
    assert data["pit_sv_fuel"] == 45.0
    assert data["session_flags"] == 4
    assert isinstance(data["session_flags"], int)
    assert data["session_time_remain"] == 900.0
    assert data["session_laps_remain"] == 12
    assert isinstance(data["session_laps_remain"], int)
    assert data["session_best_lap_time"] == 90.5

    assert data["lap_delta_to_best_lap"] == 0.5
    assert data["lap_delta_to_best_lap_ok"] is False
    assert data["lap_delta_to_session_best_lap"] == -0.25
    assert data["lap_delta_to_session_best_lap_ok"] is True
    assert data["lap_delta_to_optimal_lap"] == 0.1
    assert data["lap_delta_to_optimal_lap_ok"] is True
    assert data["lap_delta_to_session_optimal_lap"] == 0.2
    assert data["lap_delta_to_session_optimal_lap_ok"] is True
    assert data["lap_delta_to_session_last_lap"] == -0.1
    assert data["lap_delta_to_session_last_lap_ok"] is True
    assert data["lap_delta_to_all_time_best_lap"] == 0.3
    assert data["lap_delta_to_all_time_best_lap_ok"] is False
    assert data["lap_delta_to_all_time_optimal_lap"] == 0.4
    assert data["lap_delta_to_all_time_optimal_lap_ok"] is True

    assert data["lap_current_lap_time"] == 12.3
    assert data["lap_best_lap_time"] == 90.1
    assert data["lap_last_lap_time"] == 90.2
    assert data["lap_optimal_lap_time"] == 89.9
    assert data["session_optimal_lap_time"] == 88.8
    assert data["all_time_best_lap_time"] == 90.0
    assert data["all_time_optimal_lap_time"] == 89.5

    grid = data["grid"]
    assert set(grid) == {"1", "2", "3"}
    for car in grid.values():
        assert set(car) == EXPECTED_GRID_KEYS
    assert grid["1"]["Lap"] == 2
    assert grid["1"]["LapCompleted"] == 1
    assert grid["1"]["LapDistPct"] == 0.25
    assert grid["1"]["TrackSurface"] == 1
    assert grid["1"]["OnPitRoad"] is False
    assert grid["1"]["Position"] == 2
    assert grid["1"]["ClassPosition"] == 1
    assert grid["1"]["Gate"] == 1
    assert grid["1"]["SessionFlags"] == 0
    assert grid["1"]["F2Time"] == 1.5
    assert grid["1"]["EstTime"] == 0.5
    assert grid["1"]["LastLapTime"] == 90.0
    assert grid["1"]["BestLapTime"] == 89.9
    assert grid["1"]["Steer"] == 0.1
    assert grid["1"]["RPM"] == 6000
    assert grid["1"]["Gear"] == 4
    assert grid["1"]["TireCompound"] == 1
    assert grid["1"]["QualTireCompound"] == 0
    assert grid["1"]["PaceLine"] == 0
    assert grid["1"]["PaceRow"] == 0
    assert grid["1"]["PaceFlags"] == 0
    assert grid["2"]["TrackSurface"] == 3
    assert grid["2"]["OnPitRoad"] is True
    assert grid["2"]["BestLapTime"] == 89.0
    assert grid["2"]["Steer"] is None
    assert grid["3"]["Lap"] == 4
    assert grid["3"]["TrackSurface"] == 0
    assert grid["3"]["Position"] == 3
    assert grid["3"]["BestLapTime"] == 90.5


def test_read_snapshot_missing_variables_use_defaults():
    reader = make_reader(ir=DictIR({"Speed": 1.0, "Lap": 2.0}), names=["Speed", "Lap"])
    reader.track_id = 42

    data = reader._read_snapshot()

    assert set(data) == EXPECTED_SNAPSHOT_KEYS
    assert data["speed"] == pytest.approx(3.6)
    assert data["rpm"] == 0.0
    assert data["gear"] == 0
    assert data["throttle"] == 0.0
    assert data["brake"] == 0.0
    assert data["clutch"] == 0.0
    assert data["wheel_angle"] == 0.0
    assert data["shift_indicator_pct"] == 0.0
    assert data["track_id"] == 42
    assert data["session_time"] == 0.0
    assert data["lap"] == 2
    assert data["lap_number"] == 2
    assert data["lap_dist_pct"] == 0.0
    assert data["player_car_idx"] is None
    assert data["lat"] is None
    assert data["lon"] is None
    assert data["yaw"] == 0.0
    assert data["yaw_north"] == 0.0
    assert data["yaw_rate"] == 0.0
    assert data["vx"] == 0.0
    assert data["vy"] == 0.0
    assert data["vz"] == 0.0
    assert data["g_lat"] == 0.0
    assert data["g_lon"] == 0.0
    assert data["lf_speed"] == pytest.approx(3.6)
    assert data["rf_speed"] == pytest.approx(3.6)
    assert data["lr_speed"] == pytest.approx(3.6)
    assert data["rr_speed"] == pytest.approx(3.6)
    assert data["slip_angle"] == 0.0
    assert data["car_left_right"] == 0
    assert data["abs_active"] is False
    assert data["tc_active"] is False
    assert data["wheel_lock"] is False
    assert data["fuel_level"] == 0.0
    assert data["fuel_use_per_hour"] == 0.0
    assert data["fuel_level_pct"] == 0.0
    assert data["air_temp"] == 0.0
    assert data["track_temp"] == 0.0
    assert data["wind_vel"] == 0.0
    assert data["wind_dir"] == 0.0
    assert data["skies"] == 0
    assert data["on_pit_road"] is False
    assert data["pit_sv_flags"] == 0
    assert data["pit_sv_fuel"] == 0.0
    assert data["session_flags"] == 0
    assert data["session_time_remain"] == 0.0
    assert data["session_laps_remain"] == 0
    assert data["session_best_lap_time"] == -1
    assert data["lap_delta_to_best_lap"] == 0.0
    assert data["lap_delta_to_best_lap_ok"] is True
    assert data["lap_delta_to_session_best_lap"] == 0.0
    assert data["lap_delta_to_session_best_lap_ok"] is True
    assert data["lap_delta_to_optimal_lap"] == 0.0
    assert data["lap_delta_to_optimal_lap_ok"] is True
    assert data["lap_delta_to_session_optimal_lap"] == 0.0
    assert data["lap_delta_to_session_optimal_lap_ok"] is True
    assert data["lap_delta_to_session_last_lap"] == 0.0
    assert data["lap_delta_to_session_last_lap_ok"] is True
    assert data["lap_delta_to_all_time_best_lap"] == 0.0
    assert data["lap_delta_to_all_time_best_lap_ok"] is True
    assert data["lap_delta_to_all_time_optimal_lap"] == 0.0
    assert data["lap_delta_to_all_time_optimal_lap_ok"] is True
    assert data["lap_current_lap_time"] == 0.0
    assert data["lap_best_lap_time"] == 0.0
    assert data["lap_last_lap_time"] == 0.0
    assert data["lap_optimal_lap_time"] == 0.0
    assert data["session_optimal_lap_time"] == 0.0
    assert data["all_time_best_lap_time"] == 0.0
    assert data["all_time_optimal_lap_time"] == 0.0
    assert data["grid"] == {}


def test_read_snapshot_uses_session_last_lap_and_lap_session_optimal_fallbacks():
    values = {
        "LapDeltaToSessionLastLap": -0.3,
        "LapDeltaToSessionLastLap_OK": 0.0,
        "LapSessionOptimalLapTime": 88.0,
    }
    reader = make_reader(ir=DictIR(values), names=list(values))

    data = reader._read_snapshot()

    assert data["lap_delta_to_session_last_lap"] == -0.3
    assert data["lap_delta_to_session_last_lap_ok"] is False
    assert data["session_optimal_lap_time"] == 88.0


def test_read_snapshot_prefers_primary_names_over_fallbacks():
    values = {
        "LapDeltaToSessionLastlLap": -0.1,
        "LapDeltaToSessionLastLap": -9.9,
        "LapDeltaToSessionLastlLap_OK": 1.0,
        "LapDeltaToSessionLastLap_OK": 0.0,
        "SessionOptimalLapTime": 80.0,
        "LapSessionOptimalLapTime": 70.0,
    }
    reader = make_reader(ir=DictIR(values), names=list(values))

    data = reader._read_snapshot()

    assert data["lap_delta_to_session_last_lap"] == -0.1
    assert data["lap_delta_to_session_last_lap_ok"] is True
    assert data["session_optimal_lap_time"] == 80.0


def test_read_snapshot_applies_wheel_physics():
    values = {
        "Speed": 50.0,
        "Brake": 0.5,
        "LFspeed": 1.0,
        "RFspeed": 50.0,
        "LRspeed": 50.0,
        "RRspeed": 50.0,
    }
    reader = make_reader(ir=DictIR(values), names=list(values))

    data = reader._read_snapshot()

    assert data["speed"] == pytest.approx(180.0)
    assert data["abs_active"] is True
    assert data["wheel_lock"] is True
    assert data["tc_active"] is False


def test_read_grid_ignores_non_list_track_surface():
    scalar_reader = make_reader(ir=DictIR({"CarIdxTrackSurface": 5}), names=["CarIdxTrackSurface"])
    assert scalar_reader._read_grid() == {}

    missing_reader = make_reader(ir=DictIR({}), names=[])
    assert missing_reader._read_grid() == {}


def test_read_grid_non_list_car_variables_become_none():
    values = {"CarIdxTrackSurface": [1, 2], "CarIdxLap": 7}
    reader = make_reader(ir=DictIR(values), names=list(values))

    grid = reader._read_grid()

    assert set(grid) == {"0", "1"}
    for car in grid.values():
        assert set(car) == EXPECTED_GRID_KEYS
        assert car["TrackSurface"] == 1 or car["TrackSurface"] == 2
        assert car["Lap"] is None
        assert car["Steer"] is None


# --- init / read / connection handling ---


def test_init_sets_defaults_without_connecting(monkeypatch):
    fake_ir = FakeLiveIR()
    monkeypatch.setattr(live_reader_module.irsdk, "IRSDK", lambda: fake_ir)
    monkeypatch.setattr(IRacingLiveReader, "_connect_blocking", lambda self: None)
    monkeypatch.setattr(IRacingLiveReader, "_refresh_session_metadata", lambda self: None)

    reader = IRacingLiveReader(reconnect_interval=3.0)

    assert reader.reconnect_interval == 3.0
    assert reader.ir is fake_ir
    assert reader.names == []
    assert reader.player_name == "Unknown Player"
    assert reader.track_name == "Unknown Track"
    assert reader.track_id == 165
    assert reader.track_length is None
    assert reader.sectors == []
    assert reader._last_session_tick is None


def test_read_returns_snapshot_and_unfreezes():
    ir = FakeLiveIR(values={"SessionTick": 1, "Speed": 10.0})
    ir.is_initialized = True
    ir.is_connected = True
    reader = make_reader(ir=ir, names=["SessionTick", "Speed"])

    data = reader.read()

    assert data["speed"] == pytest.approx(36.0)
    assert reader._last_session_tick == 1
    assert ir.freeze_calls == 1
    assert ir.unfreeze_calls == 1
    assert ir.shutdown_calls == 0


def test_read_skips_duplicate_session_tick(monkeypatch):
    sleeps = []
    monkeypatch.setattr(live_reader_module.time, "sleep", sleeps.append)
    ir = TickSequenceIR(ticks=[5, 6], values={"Speed": 10.0})
    reader = make_reader(ir=ir, names=["SessionTick", "Speed"])
    reader._last_session_tick = 5

    data = reader.read()

    assert sleeps == [0.005]
    assert ir.freeze_calls == 2
    assert ir.unfreeze_calls == 2
    assert data["speed"] == pytest.approx(36.0)
    assert reader._last_session_tick == 6


def test_read_recovers_from_error_by_reconnecting(monkeypatch):
    sleeps = []
    monkeypatch.setattr(live_reader_module.time, "sleep", sleeps.append)
    ir = FakeLiveIR(values={"SessionTick": 1, "Speed": 10.0}, fail_freeze=1)
    reader = make_reader(ir=ir, names=["SessionTick", "Speed"])
    reader.reconnect_interval = 0.5

    data = reader.read()

    assert data["speed"] == pytest.approx(36.0)
    assert sleeps == [0.5]
    assert ir.freeze_calls == 2
    assert ir.startup_calls == 2
    assert ir.shutdown_calls >= 2
    assert reader._last_session_tick == 1


def test_connect_blocking_retries_until_startup_succeeds(monkeypatch):
    sleeps = []
    monkeypatch.setattr(live_reader_module.time, "sleep", sleeps.append)
    ir = FakeLiveIR(values={"Speed": 1.0}, fail_startup=1)
    reader = make_reader(ir=ir)
    reader.reconnect_interval = 0.25

    reader._connect_blocking()

    assert ir.startup_calls == 2
    assert ir.shutdown_calls == 1
    assert sleeps == [0.25]
    assert reader.names == ["Speed"]
