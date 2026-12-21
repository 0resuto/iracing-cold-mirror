import math
from types import SimpleNamespace

import pytest
import yaml

from telemetry.collector import ibt_reader as ibt_reader_module
from telemetry.collector.drivers import build_session_drivers, safe_int
from telemetry.collector.ibt_reader import IBTReader

EXPECTED_DRIVER_KEYS = {
    "CarIdx",
    "UserName",
    "CarNumber",
    "CarClassID",
    "CarClassShortName",
    "CarScreenName",
    "CarScreenNameShort",
    "TeamName",
    "IRating",
    "LicLevel",
    "LicSubLevel",
    "LicString",
    "LicColor",
    "StartingPosition",
    "IsSpectator",
    "IsPaceCar",
    "CarPath",
    "CarID",
    "CarClassRelSpeed",
    "CarClassEstLapTime",
    "CarClassMaxFuelPct",
    "CarClassWeightPenalty",
    "CarClassPowerAdjust",
    "CarClassDryTireSetLimit",
    "CarClassColor",
}

EXPECTED_IBT_KEYS = {
    "speed",
    "rpm",
    "gear",
    "throttle",
    "brake",
    "wheel_angle",
    "session_time",
    "lap",
    "lap_dist_pct",
    "lat",
    "lon",
    "track_id",
    "yaw",
    "yaw_north",
    "yaw_rate",
    "vx",
    "vy",
    "vz",
    "slip_angle",
    "g_lat",
    "g_lon",
    "lf_speed",
    "rf_speed",
    "lr_speed",
    "rr_speed",
    "car_left_right",
    "abs_active",
    "tc_active",
    "wheel_lock",
}

SAMPLE_NAMES = [
    "Speed",
    "RPM",
    "Gear",
    "Throttle",
    "Brake",
    "SteeringWheelAngle",
    "SessionTime",
    "Lap",
    "LapDistPct",
    "Lat",
    "Lon",
    "Yaw",
    "YawNorth",
    "YawRate",
    "VelocityX",
    "VelocityY",
    "VelocityZ",
    "LatAccel",
    "LongAccel",
    "LFspeed",
    "RFspeed",
    "LRspeed",
    "RRspeed",
    "CarLeftRight",
]

SAMPLE_VALUES = {
    "Speed": [50.0, 1.0],
    "RPM": [7000.0, 7100.0],
    "Gear": [3.9, 1.0],
    "Throttle": [0.2, 0.9],
    "Brake": [0.5, 0.0],
    "SteeringWheelAngle": [-0.2, 0.3],
    "SessionTime": [10.0, 11.0],
    "Lap": [2.9, 3.0],
    "LapDistPct": [0.25, 0.5],
    "Lat": [35.1, 35.2],
    "Lon": [-80.2, -80.3],
    "Yaw": [1.0, 2.0],
    "YawNorth": [0.1, 0.2],
    "YawRate": [0.05, 0.06],
    "VelocityX": [30.0, 5.0],
    "VelocityY": [10.0, 5.0],
    "VelocityZ": [0.5, 0.6],
    "LatAccel": [4.905, 0.0],
    "LongAccel": [-9.81, 0.0],
    "LFspeed": [1.0, 2.0],
    "RFspeed": [50.0, 3.0],
    "LRspeed": [50.0, 4.0],
    "RRspeed": [50.0, 5.0],
    "CarLeftRight": [2.0, 0.0],
}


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


def default_session_info():
    pace_car = make_driver(0, "Alice", IsPaceCar=1)
    del pace_car["CarIsPaceCar"]
    return {
        "WeekendInfo": {
            "TrackName": "Spa-Francorchamps",
            "TrackID": 42,
            "TrackLength": "4.5 km",
        },
        "DriverInfo": {
            "DriverCarIdx": 1,
            "DriverCarRedLine": 7800,
            "Drivers": [
                pace_car,
                make_driver(1, "Bob", CarIsPaceCar=0, IsPaceCar=1),
                make_driver(2, "Carol", CarIsPaceCar=1),
            ],
        },
        "SplitTimeInfo": {
            "Sectors": [
                {"SectorNum": 0, "SectorStartPct": 0.0},
                {"SectorNum": 1, "SectorStartPct": 0.5},
            ]
        },
    }


class FakeIBT:
    def __init__(self, header, shared_mem, names, samples, values):
        self._header = header
        self._shared_mem = shared_mem
        self.var_headers_names = names or []
        self._samples = samples
        self._values = values or {}
        self.opened_path = None
        self.closed = False

    def open(self, path):
        self.opened_path = path

    def get_all(self, name):
        if name == "SessionTime":
            return self._samples
        return None

    def get(self, idx, name):
        series = self._values.get(name)
        if series is None:
            return None
        return series[idx]

    def close(self):
        self.closed = True


def build_fake_ibt(
    session_info=None,
    *,
    header=True,
    names=None,
    samples=None,
    values=None,
):
    if session_info is None:
        session_info = default_session_info()
    if isinstance(session_info, dict):
        raw = yaml.safe_dump(session_info).encode("utf-8")
    elif isinstance(session_info, str):
        raw = session_info.encode("utf-8")
    else:
        raw = session_info
    prefix = b"IRSDK_HEADER"
    null_padding = b"\x00" * 8
    shared_mem = prefix + raw + null_padding
    header_obj = (
        SimpleNamespace(
            session_info_offset=len(prefix),
            session_info_len=len(raw) + len(null_padding),
        )
        if header
        else None
    )
    return FakeIBT(header_obj, shared_mem, names, samples, values)


@pytest.fixture
def use_fake_ibt(monkeypatch):
    def _install(fake):
        monkeypatch.setattr(ibt_reader_module.irsdk, "IBT", lambda: fake)
        return fake

    return _install


def make_reader(use_fake_ibt, **fake_kwargs):
    defaults = {
        "names": SAMPLE_NAMES,
        "samples": [10.0, 11.0],
        "values": SAMPLE_VALUES,
    }
    defaults.update(fake_kwargs)
    fake = build_fake_ibt(**defaults)
    use_fake_ibt(fake)
    return IBTReader("session.ibt"), fake


def single_sample_values(**overrides):
    values = {name: [series[0]] for name, series in SAMPLE_VALUES.items()}
    for name, value in overrides.items():
        values[name] = [value]
    return values


# --- shared helpers (drivers.py) ---


@pytest.mark.parametrize(
    ("value", "default", "expected"),
    [
        (3.9, 0, 3),
        (3.0, 0, 3),
        ("3", 0, 0),
        (None, 7, 7),
        ("abc", 5, 5),
        (float("nan"), 9, 9),
        (float("nan"), 0, 0),
        ([], 4, 4),
        (True, 0, 1),
    ],
)
def test_safe_int_semantics(value, default, expected):
    assert safe_int(value, default) == expected


def test_build_session_drivers_maps_superset_schema():
    raw = make_driver(
        3,
        "Driver",
        CarClassShortName="LMP2",
        CarScreenName="Oreca 07",
        CarScreenNameShort="Oreca",
        CarIsPaceCar=0,
        IsPaceCar=1,
        IgnoredField="ignored",
    )

    assert build_session_drivers([raw]) == [
        {
            "CarIdx": 3,
            "UserName": "Driver",
            "CarNumber": "04",
            "CarClassID": 10,
            "CarClassShortName": "LMP2",
            "CarScreenName": "Oreca 07",
            "CarScreenNameShort": "Oreca",
            "TeamName": "Team 3",
            "IRating": 2003,
            "LicLevel": 15,
            "LicSubLevel": 300,
            "LicString": "A 3.00",
            "LicColor": "#ff0000",
            "StartingPosition": 4,
            "IsSpectator": 0,
            "IsPaceCar": 0,
            "CarPath": "carpath3",
            "CarID": 103,
            "CarClassRelSpeed": 0,
            "CarClassEstLapTime": 140.0,
            "CarClassMaxFuelPct": 0.95,
            "CarClassWeightPenalty": 0.0,
            "CarClassPowerAdjust": 0.0,
            "CarClassDryTireSetLimit": "12",
            "CarClassColor": 16711680,
        }
    ]
    assert set(build_session_drivers([raw])[0]) == EXPECTED_DRIVER_KEYS


def test_build_session_drivers_falls_back_to_is_pace_car_and_defaults_to_none():
    result = build_session_drivers([{"CarIdx": 4, "IsPaceCar": 1}])

    assert len(result) == 1
    assert set(result[0]) == EXPECTED_DRIVER_KEYS
    assert result[0]["CarIdx"] == 4
    assert result[0]["IsPaceCar"] == 1
    assert all(
        value is None for key, value in result[0].items() if key not in {"CarIdx", "IsPaceCar"}
    )
    assert build_session_drivers([]) == []


# --- IBTReader ---


@pytest.mark.parametrize("header", [None, {}])
def test_invalid_header_raises_value_error(use_fake_ibt, header):
    fake = build_fake_ibt()
    fake._header = header
    use_fake_ibt(fake)

    with pytest.raises(ValueError, match="not a valid iRacing IBT telemetry file"):
        IBTReader("broken.ibt")


def test_metadata_parsed(use_fake_ibt):
    fake = build_fake_ibt(names=SAMPLE_NAMES, samples=[10.0, 11.0], values=SAMPLE_VALUES)
    use_fake_ibt(fake)

    reader = IBTReader("session.ibt")

    assert fake.opened_path == "session.ibt"
    assert reader.num_samples == 2
    assert reader.current_idx == 0
    assert reader.track_name == "Spa-Francorchamps"
    assert reader.track_id == 42
    assert reader.track_length == 4500
    assert reader.redline_rpm == 7800
    assert reader.player_name == "Bob"
    assert reader.car_name == "Car 1"
    assert reader.sectors == [
        {"SectorNum": 0, "SectorStartPct": 0.0},
        {"SectorNum": 1, "SectorStartPct": 0.5},
    ]
    assert len(reader.session_drivers) == 3
    by_idx = {driver["CarIdx"]: driver for driver in reader.session_drivers}
    assert by_idx[0]["IsPaceCar"] == 1
    assert by_idx[1]["IsPaceCar"] == 0
    assert by_idx[2]["IsPaceCar"] == 1
    assert by_idx[1]["CarClassShortName"] == "GT3"
    assert by_idx[1]["CarScreenName"] == "Car 1"
    assert by_idx[1]["CarScreenNameShort"] == "C1"
    assert set(by_idx[1]) == EXPECTED_DRIVER_KEYS


@pytest.mark.parametrize(
    ("overrides", "expected_car_name"),
    [
        ({"CarScreenName": None}, "GT3"),
        ({"CarScreenName": None, "CarClassShortName": None}, "carpath1"),
        ({"CarScreenName": None, "CarClassShortName": None, "CarPath": None}, "Unknown Car"),
    ],
)
def test_car_name_fallbacks(use_fake_ibt, overrides, expected_car_name):
    info = default_session_info()
    info["DriverInfo"]["Drivers"][1].update(overrides)
    use_fake_ibt(build_fake_ibt(info))

    reader = IBTReader("session.ibt")

    assert reader.car_name == expected_car_name
    assert reader.player_name == "Bob"


def test_player_name_defaults_when_username_key_missing(use_fake_ibt):
    info = default_session_info()
    del info["DriverInfo"]["Drivers"][1]["UserName"]
    use_fake_ibt(build_fake_ibt(info))

    reader = IBTReader("session.ibt")

    assert reader.player_name == "Unknown Player"


@pytest.mark.parametrize("raw_length", ["N/A", "", None])
def test_malformed_track_length_becomes_none(use_fake_ibt, raw_length):
    info = default_session_info()
    info["WeekendInfo"]["TrackLength"] = raw_length
    use_fake_ibt(build_fake_ibt(info))

    reader = IBTReader("session.ibt")

    assert reader.track_length is None
    assert reader.track_name == "Spa-Francorchamps"


@pytest.mark.parametrize("session_info", [{}, b"", "WeekendInfo: [unclosed"])
def test_missing_or_invalid_session_info_uses_defaults(use_fake_ibt, session_info):
    fake = build_fake_ibt(session_info, names=SAMPLE_NAMES, samples=[1.0], values={})
    use_fake_ibt(fake)

    reader = IBTReader("session.ibt")

    assert reader.track_name == "Unknown Track"
    assert reader.track_id == 165
    assert reader.track_length is None
    assert reader.redline_rpm == 8500
    assert reader.player_name == "Unknown Player"
    assert reader.car_name == "Unknown Car"
    assert reader.session_drivers == []
    assert reader.sectors == []


def test_read_returns_frame_values_and_advances_index(use_fake_ibt):
    reader, _ = make_reader(use_fake_ibt)

    first = reader.read()

    assert reader.current_idx == 1
    assert set(first) == EXPECTED_IBT_KEYS
    assert first["speed"] == pytest.approx(180.0)
    assert first["rpm"] == 7000.0
    assert first["gear"] == 3
    assert first["throttle"] == 0.2
    assert first["brake"] == 0.5
    assert first["wheel_angle"] == -0.2
    assert first["session_time"] == 10.0
    assert first["lap"] == 2
    assert first["lap_dist_pct"] == 0.25
    assert first["lat"] == 35.1
    assert first["lon"] == -80.2
    assert first["track_id"] == 42
    assert first["yaw"] == 1.0
    assert first["yaw_north"] == 0.1
    assert first["yaw_rate"] == 0.05
    assert first["vx"] == 30.0
    assert first["vy"] == 10.0
    assert first["vz"] == 0.5
    assert first["slip_angle"] == pytest.approx(math.degrees(math.atan2(10.0, 30.0)))
    assert first["g_lat"] == pytest.approx(0.5)
    assert first["g_lon"] == pytest.approx(-1.0)
    assert first["lf_speed"] == pytest.approx(3.6)
    assert first["rf_speed"] == pytest.approx(180.0)
    assert first["lr_speed"] == pytest.approx(180.0)
    assert first["rr_speed"] == pytest.approx(180.0)
    assert first["car_left_right"] == 2.0
    # calculate_wheel_physics: 180 km/h, brake 0.5, LF wheel at 3.6 km/h
    assert first["abs_active"] is True
    assert first["wheel_lock"] is True
    assert first["tc_active"] is False

    second = reader.read()

    assert reader.current_idx == 2
    assert second["speed"] == pytest.approx(3.6)
    assert second["rpm"] == 7100.0
    assert second["gear"] == 1
    assert second["lap"] == 3
    assert second["throttle"] == 0.9
    assert second["brake"] == 0.0
    assert second["slip_angle"] == 0.0
    assert second["lf_speed"] == pytest.approx(7.2)
    assert second["abs_active"] is False
    assert second["wheel_lock"] is False
    assert second["tc_active"] is False

    assert reader.read() is None
    assert reader.current_idx == 2


def test_read_applies_traction_control_flag(use_fake_ibt):
    values = single_sample_values(Throttle=0.9, Brake=0.0, RRspeed=60.0)
    reader, _ = make_reader(use_fake_ibt, samples=[1.0], values=values)

    data = reader.read()

    assert data["speed"] == pytest.approx(180.0)
    assert data["tc_active"] is True
    assert data["abs_active"] is False
    assert data["wheel_lock"] is False


@pytest.mark.parametrize("samples", [None, []])
def test_no_samples_returns_none(use_fake_ibt, samples):
    fake = build_fake_ibt(names=SAMPLE_NAMES, samples=samples, values={})
    use_fake_ibt(fake)

    reader = IBTReader("session.ibt")

    assert reader.num_samples == 0
    assert reader.read() is None
    assert reader.current_idx == 0


def test_read_missing_variables_fall_back_to_defaults(use_fake_ibt):
    reader, _ = make_reader(use_fake_ibt, names=[], samples=[10.0], values={})

    data = reader.read()

    assert data == {
        "speed": 0.0,
        "rpm": 0.0,
        "gear": 0,
        "throttle": 0.0,
        "brake": 0.0,
        "wheel_angle": 0.0,
        "session_time": 0.0,
        "lap": 0,
        "lap_dist_pct": 0.0,
        "lat": 0.0,
        "lon": 0.0,
        "track_id": 42,
        "yaw": 0.0,
        "yaw_north": 0.0,
        "yaw_rate": 0.0,
        "vx": 0.0,
        "vy": 0.0,
        "vz": 0.0,
        "slip_angle": 0.0,
        "g_lat": 0.0,
        "g_lon": 0.0,
        "lf_speed": 0.0,
        "rf_speed": 0.0,
        "lr_speed": 0.0,
        "rr_speed": 0.0,
        "car_left_right": 0,
        "abs_active": False,
        "tc_active": False,
        "wheel_lock": False,
    }


def test_read_present_variable_returning_none_uses_default(use_fake_ibt):
    reader, _ = make_reader(use_fake_ibt, names=["Speed"], samples=[10.0], values={"Speed": [None]})

    data = reader.read()

    assert data["speed"] == 0.0
    assert data["lf_speed"] == 0.0
    assert data["g_lat"] == 0.0


def test_read_wheel_speeds_default_to_speed_when_missing(use_fake_ibt):
    reader, _ = make_reader(use_fake_ibt, names=["Speed"], samples=[10.0], values={"Speed": [20.0]})

    data = reader.read()

    assert data["speed"] == pytest.approx(72.0)
    assert data["lf_speed"] == pytest.approx(72.0)
    assert data["rf_speed"] == pytest.approx(72.0)
    assert data["lr_speed"] == pytest.approx(72.0)
    assert data["rr_speed"] == pytest.approx(72.0)
    assert data["g_lat"] == 0.0
    assert data["g_lon"] == 0.0
    assert data["slip_angle"] == 0.0


def test_close_closes_ibt(use_fake_ibt):
    reader, fake = make_reader(use_fake_ibt)

    reader.close()

    assert fake.closed is True


def test_close_without_close_method_is_noop(use_fake_ibt):
    reader, _ = make_reader(use_fake_ibt)
    reader.ibt = object()

    reader.close()
