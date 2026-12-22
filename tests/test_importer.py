import hashlib
from unittest.mock import MagicMock, patch

import pytest

from telemetry.db.models import Lap, Player, Sector, Session, Telemetry
from telemetry.services.importer import get_file_hash, import_ibt_to_db

FAKE_TELEMETRY = [
    {
        "lap": 0,
        "session_time": 10.0,
        "lap_dist_pct": 0.05,
        "speed": 100,
        "rpm": 5000,
        "gear": 2,
        "throttle": 1.0,
        "brake": 0.0,
        "wheel_angle": 0.0,
    },
    {
        "lap": 1,
        "session_time": 25.0,
        "lap_dist_pct": 0.99,
        "speed": 150,
        "rpm": 6000,
        "gear": 3,
        "throttle": 1.0,
        "brake": 0.0,
        "wheel_angle": 0.0,
    },
    {
        "lap": 1,
        "session_time": 30.0,
        "lap_dist_pct": 0.10,
        "speed": 200,
        "rpm": 7000,
        "gear": 4,
        "throttle": 1.0,
        "brake": 0.0,
        "wheel_angle": 0.0,
    },
]


def _frame(lap=0, session_time=0.0, lap_dist_pct=0.0, **overrides):
    frame = {
        "lap": lap,
        "session_time": session_time,
        "lap_dist_pct": lap_dist_pct,
        "speed": 100,
        "rpm": 5000,
        "gear": 2,
        "throttle": 1.0,
        "brake": 0.0,
        "wheel_angle": 0.0,
    }
    frame.update(overrides)
    return frame


def _make_reader(frames, **overrides):
    """Build a mocked IBTReader that yields ``frames`` and then returns None."""
    reader = MagicMock()
    reader.player_name = "Test Player"
    reader.track_name = "Test Track"
    reader.car_name = "Test Car"
    reader.sectors = []
    reader.num_samples = len(frames)
    reader.redline_rpm = 8500
    reader.track_length = None
    for key, value in overrides.items():
        setattr(reader, key, value)
    reader.read.side_effect = list(frames) + [None]
    return reader


@patch("telemetry.services.importer.get_file_hash")
@patch("telemetry.services.importer.IBTReader")
def test_import_ibt_to_db_happy_path(mock_reader_class, mock_get_file_hash, db_session):
    mock_get_file_hash.return_value = "fake_hash_123"
    mock_instance = MagicMock()
    mock_instance.player_name = "Test Player"
    mock_instance.track_name = "Test Track"
    mock_instance.car_name = "Test Car"
    mock_instance.sectors = [{"SectorStartPct": 0.0}, {"SectorStartPct": 0.5}]
    mock_instance.num_samples = len(FAKE_TELEMETRY)
    mock_instance.redline_rpm = 8500

    mock_instance.read.side_effect = FAKE_TELEMETRY + [None]

    mock_reader_class.return_value = mock_instance

    success = import_ibt_to_db("dummy_path.ibt", lambda: db_session)

    assert success is True

    session = db_session.query(Session).first()
    assert session is not None
    assert session.track_name == "Test Track"
    assert session.player.name == "Test Player"

    laps = db_session.query(Lap).order_by(Lap.lap_number).all()
    assert len(laps) == 2
    assert laps[0].lap_number == 0
    assert laps[1].lap_number == 1

    sectors = db_session.query(Sector).all()
    assert len(sectors) == 2

    telemetry_points = db_session.query(Telemetry).count()
    assert telemetry_points == len(FAKE_TELEMETRY)


@patch("telemetry.services.importer.get_file_hash")
@patch("telemetry.services.importer.IBTReader")
def test_duplicate_file_hash_skips_import(mock_reader_class, mock_get_file_hash, db_session):
    mock_get_file_hash.return_value = "dup_hash"
    reader = _make_reader(FAKE_TELEMETRY)
    mock_reader_class.return_value = reader

    player = Player(name="Existing Player")
    db_session.add(player)
    db_session.flush()
    db_session.add(Session(player_id=player.id, track_name="Existing Track", file_hash="dup_hash"))
    db_session.commit()

    success = import_ibt_to_db("dummy_path.ibt", lambda: db_session)

    assert success is False
    assert db_session.query(Session).count() == 1
    assert db_session.query(Session).first().file_hash == "dup_hash"
    assert db_session.query(Player).count() == 1
    assert db_session.query(Lap).count() == 0
    assert db_session.query(Telemetry).count() == 0
    reader.read.assert_not_called()
    reader.close.assert_called_once()


@patch("telemetry.services.importer.get_file_hash")
@patch("telemetry.services.importer.IBTReader")
def test_reader_returning_none_on_first_read_returns_false(
    mock_reader_class, mock_get_file_hash, db_session
):
    mock_get_file_hash.return_value = "empty_hash"
    reader = _make_reader([])
    mock_reader_class.return_value = reader

    success = import_ibt_to_db("dummy_path.ibt", lambda: db_session)

    assert success is False
    assert db_session.query(Session).count() == 0
    assert db_session.query(Lap).count() == 0
    assert db_session.query(Telemetry).count() == 0
    reader.close.assert_called_once()


@patch("telemetry.services.importer.get_file_hash")
@patch("telemetry.services.importer.IBTReader")
def test_short_lap_is_marked_invalid(mock_reader_class, mock_get_file_hash, db_session):
    mock_get_file_hash.return_value = "short_lap_hash"
    frames = [
        _frame(lap=0, session_time=0.0, lap_dist_pct=0.05),
        _frame(lap=0, session_time=5.0, lap_dist_pct=0.99),
        _frame(lap=1, session_time=6.0, lap_dist_pct=0.10),
    ]
    mock_reader_class.return_value = _make_reader(frames)

    success = import_ibt_to_db("dummy_path.ibt", lambda: db_session)

    assert success is True
    laps = db_session.query(Lap).order_by(Lap.lap_number).all()
    assert len(laps) == 2
    assert laps[0].lap_number == 0
    assert laps[0].lap_time == -1.0
    assert laps[1].lap_number == 1
    assert laps[1].lap_time == -1.0


@patch("telemetry.services.importer.get_file_hash")
@patch("telemetry.services.importer.IBTReader")
def test_valid_lap_keeps_time_and_final_unfinished_lap_is_invalid(
    mock_reader_class, mock_get_file_hash, db_session
):
    mock_get_file_hash.return_value = "valid_lap_hash"
    frames = [
        _frame(lap=1, session_time=100.0, lap_dist_pct=0.05),
        _frame(lap=1, session_time=120.0, lap_dist_pct=0.99),
        _frame(lap=2, session_time=121.0, lap_dist_pct=0.05),
    ]
    mock_reader_class.return_value = _make_reader(frames)

    success = import_ibt_to_db("dummy_path.ibt", lambda: db_session)

    assert success is True
    laps = db_session.query(Lap).order_by(Lap.lap_number).all()
    assert [lap.lap_number for lap in laps] == [1, 2]
    assert laps[0].lap_time == pytest.approx(20.0)
    assert laps[1].lap_time == -1.0
    session = db_session.query(Session).first()
    assert session.duration_seconds == pytest.approx(121.0)


@patch("telemetry.services.importer.get_file_hash")
@patch("telemetry.services.importer.IBTReader")
def test_lap_wrap_creates_new_lap(mock_reader_class, mock_get_file_hash, db_session):
    mock_get_file_hash.return_value = "wrap_hash"
    frames = [
        _frame(lap=1, session_time=20.0, lap_dist_pct=0.10),
        _frame(lap=1, session_time=35.0, lap_dist_pct=0.99),
        _frame(lap=2, session_time=40.0, lap_dist_pct=0.05),
        _frame(lap=2, session_time=50.0, lap_dist_pct=0.60),
    ]
    mock_reader_class.return_value = _make_reader(frames)

    success = import_ibt_to_db("dummy_path.ibt", lambda: db_session)

    assert success is True
    laps = db_session.query(Lap).order_by(Lap.lap_number).all()
    assert [lap.lap_number for lap in laps] == [1, 2]
    assert laps[0].lap_time == pytest.approx(15.0)
    assert laps[1].lap_time == -1.0

    lap_one_id, lap_two_id = laps[0].id, laps[1].id
    telemetry = db_session.query(Telemetry).order_by(Telemetry.session_time).all()
    assert len(telemetry) == 4
    assert [point.lap_id for point in telemetry] == [
        lap_one_id,
        lap_one_id,
        lap_two_id,
        lap_two_id,
    ]
    session = db_session.query(Session).first()
    assert session.duration_seconds == pytest.approx(50.0)


@patch("telemetry.services.importer.get_file_hash")
@patch("telemetry.services.importer.IBTReader")
def test_lap_wrap_without_iracing_lap_increment_uses_next_number(
    mock_reader_class, mock_get_file_hash, db_session
):
    mock_get_file_hash.return_value = "wrap_fallback_hash"
    frames = [
        _frame(lap=1, session_time=20.0, lap_dist_pct=0.05),
        _frame(lap=1, session_time=40.0, lap_dist_pct=0.99),
        _frame(lap=1, session_time=41.0, lap_dist_pct=0.05),
        _frame(lap=1, session_time=45.0, lap_dist_pct=0.30),
    ]
    mock_reader_class.return_value = _make_reader(frames)

    success = import_ibt_to_db("dummy_path.ibt", lambda: db_session)

    assert success is True
    laps = db_session.query(Lap).order_by(Lap.lap_number).all()
    assert [lap.lap_number for lap in laps] == [1, 2]
    assert laps[0].lap_time == pytest.approx(20.0)
    assert laps[1].lap_time == -1.0


@patch("telemetry.services.importer.get_file_hash")
@patch("telemetry.services.importer.IBTReader")
def test_sector_splits_at_configured_start_pct(mock_reader_class, mock_get_file_hash, db_session):
    mock_get_file_hash.return_value = "sector_hash"
    frames = [
        _frame(lap=1, session_time=10.0, lap_dist_pct=0.10),
        _frame(lap=1, session_time=20.0, lap_dist_pct=0.55),
        _frame(lap=1, session_time=32.0, lap_dist_pct=0.85),
    ]
    sectors = [
        {"SectorStartPct": 0.0},
        {"SectorStartPct": 0.5},
        {"SectorStartPct": 0.8},
    ]
    mock_reader_class.return_value = _make_reader(frames, sectors=sectors)

    success = import_ibt_to_db("dummy_path.ibt", lambda: db_session)

    assert success is True
    lap = db_session.query(Lap).one()
    assert lap.lap_number == 1
    assert lap.lap_time == -1.0

    db_sectors = db_session.query(Sector).order_by(Sector.sector_number).all()
    assert [(s.sector_number, s.sector_time) for s in db_sectors] == [
        (0, pytest.approx(10.0)),
        (1, pytest.approx(12.0)),
    ]
    assert all(s.lap_id == lap.id for s in db_sectors)


@patch("telemetry.services.importer.get_file_hash")
@patch("telemetry.services.importer.IBTReader")
def test_progress_callback_invoked_every_progress_every_frames(
    mock_reader_class, mock_get_file_hash, db_session, monkeypatch
):
    mock_get_file_hash.return_value = "progress_hash"
    monkeypatch.setattr("telemetry.services.importer.PROGRESS_EVERY", 2)
    mock_reader_class.return_value = _make_reader(FAKE_TELEMETRY)
    callback = MagicMock()

    success = import_ibt_to_db("dummy_path.ibt", lambda: db_session, progress_callback=callback)

    assert success is True
    callback.assert_called_once_with(2, len(FAKE_TELEMETRY))


@patch("telemetry.services.importer.get_file_hash")
@patch("telemetry.services.importer.IBTReader")
def test_batches_are_flushed_when_batch_size_is_reached(
    mock_reader_class, mock_get_file_hash, db_session, monkeypatch
):
    mock_get_file_hash.return_value = "batch_hash"
    monkeypatch.setattr("telemetry.services.importer.BATCH_SIZE", 2)
    mock_reader_class.return_value = _make_reader(FAKE_TELEMETRY)

    success = import_ibt_to_db("dummy_path.ibt", lambda: db_session)

    assert success is True
    assert db_session.query(Telemetry).count() == len(FAKE_TELEMETRY)


@patch("telemetry.services.importer.get_file_hash")
@patch("telemetry.services.importer.IBTReader")
def test_reader_metadata_is_passed_through(mock_reader_class, mock_get_file_hash, db_session):
    mock_get_file_hash.return_value = "meta_hash"
    frames = [_frame(lap=1, session_time=12.5, lap_dist_pct=0.05)]
    reader = _make_reader(
        frames,
        player_name="Jane Racer",
        track_name="Spa-Francorchamps",
        track_length=7004.0,
        car_name="GT3 Car",
        redline_rpm=7800,
    )
    mock_reader_class.return_value = reader

    success = import_ibt_to_db("dummy_path.ibt", lambda: db_session)

    assert success is True
    session = db_session.query(Session).one()
    assert session.track_name == "Spa-Francorchamps"
    assert session.track_length == pytest.approx(7004.0)
    assert session.redline_rpm == 7800
    assert session.car_name == "GT3 Car"
    assert session.duration_seconds == pytest.approx(12.5)
    assert session.player.name == "Jane Racer"
    assert db_session.query(Player).one().name == "Jane Racer"


@patch("telemetry.services.importer.get_file_hash")
@patch("telemetry.services.importer.IBTReader")
def test_reader_error_mid_import_rolls_back_and_closes_reader(
    mock_reader_class, mock_get_file_hash, db_session
):
    mock_get_file_hash.return_value = "error_hash"
    reader = _make_reader([FAKE_TELEMETRY[0], RuntimeError("disk read failed")])
    mock_reader_class.return_value = reader

    with pytest.raises(RuntimeError, match="disk read failed"):
        import_ibt_to_db("dummy_path.ibt", lambda: db_session)

    assert db_session.query(Session).count() == 0
    assert db_session.query(Player).count() == 0
    assert db_session.query(Lap).count() == 0
    assert db_session.query(Telemetry).count() == 0
    reader.close.assert_called_once()


def test_get_file_hash_returns_sha256_of_file(tmp_path):
    file_path = tmp_path / "sample.ibt"
    file_path.write_bytes(b"iracing telemetry bytes")

    assert get_file_hash(str(file_path)) == hashlib.sha256(b"iracing telemetry bytes").hexdigest()
