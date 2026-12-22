import hashlib
import logging
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, NamedTuple

from sqlalchemy.orm import Session as DBSession
from tqdm import tqdm

from telemetry.collector.ibt_reader import IBTReader
from telemetry.db.models import (
    Lap as RacingLap,
)
from telemetry.db.models import (
    Player,
    Sector,
    Telemetry,
)
from telemetry.db.models import (
    Session as RacingSession,
)

MIN_VALID_LAP_TIME_S = 15.0
LAP_WRAP_FROM = 0.8
LAP_WRAP_TO = 0.2
BATCH_SIZE = 10000
PROGRESS_EVERY = 5000


def get_file_hash(file_path: str) -> str:
    sha256 = hashlib.sha256()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(4096), b""):
            sha256.update(chunk)
    return sha256.hexdigest()


logger = logging.getLogger(__name__)


def _get_or_create_player(db: DBSession, player_name: str) -> Player:
    player = db.query(Player).filter_by(name=player_name).first()
    if not player:
        player = Player(name=player_name)
        db.add(player)
        db.flush()
    return player


def _create_session(
    db: DBSession,
    player_id: int,
    track_name: str,
    car_name: str,
    file_hash: str,
    redline_rpm: int = 8500,
    track_length: float | None = None,
) -> RacingSession:
    session = RacingSession(
        track_name=track_name,
        track_length=track_length,
        player_id=player_id,
        car_name=car_name,
        file_hash=file_hash,
        redline_rpm=redline_rpm,
    )
    db.add(session)
    db.flush()
    return session


def _create_lap(db: DBSession, session: RacingSession, lap_number: int) -> RacingLap:
    lap = RacingLap(session_id=session.id, lap_number=lap_number, lap_time=0.0)
    db.add(lap)
    db.flush()
    return lap


def _create_sector(db: DBSession, lap: RacingLap, sector_number: int, sector_time: float) -> Sector:
    sector = Sector(lap_id=lap.id, sector_number=sector_number, sector_time=sector_time)
    db.add(sector)
    db.flush()
    return sector


def _build_telemetry(lap_id: int, session_time: float, data: dict[str, Any]) -> Telemetry:
    return Telemetry(
        lap_id=lap_id,
        session_time=session_time,
        speed=data["speed"],
        rpm=data["rpm"],
        gear=data["gear"],
        throttle=data["throttle"],
        brake=data["brake"],
        wheel_angle=data["wheel_angle"],
        lap_dist_pct=data.get("lap_dist_pct"),
        lat=data.get("lat"),
        lon=data.get("lon"),
        lat_accel=data.get("g_lat"),
        long_accel=data.get("g_lon"),
        yaw_rate=data.get("yaw_rate"),
        velocity_x=data.get("vx"),
        velocity_z=data.get("vz"),
        slip_angle=data.get("slip_angle"),
        lf_speed=data.get("lf_speed"),
        rf_speed=data.get("rf_speed"),
        lr_speed=data.get("lr_speed"),
        rr_speed=data.get("rr_speed"),
        abs_active=bool(data.get("abs_active")),
        tc_active=bool(data.get("tc_active")),
        wheel_lock=bool(data.get("wheel_lock")),
    )


class _SessionMetadata(NamedTuple):
    player_name: str
    track_name: str
    track_length: float | None
    car_name: str
    redline_rpm: int


def _extract_session_metadata(reader: Any) -> _SessionMetadata:
    return _SessionMetadata(
        player_name=getattr(reader, "player_name", "Unknown Player"),
        track_name=getattr(reader, "track_name", "Unknown Track"),
        track_length=getattr(reader, "track_length", None),
        car_name=getattr(reader, "car_name", "Unknown Car"),
        redline_rpm=getattr(reader, "redline_rpm", 8500),
    )


@dataclass
class _ImportState:
    """Mutable lap/sector tracking state for a single import run."""

    session: RacingSession
    current_lap: RacingLap
    current_lap_num: int
    lap_start_time: float
    sector_start_time: float
    last_lap_dist_pct: float = 0.0
    lap_last_lap_time: float = 0.0
    current_sector_id: int = 0


def _start_first_lap(
    db: DBSession, session: RacingSession, first_frame: dict[str, Any]
) -> _ImportState:
    """Create the initial lap (0 for Outlap, 1 for Lap 1) from the first frame."""
    current_lap_num = first_frame.get("lap", 0)
    lap_start_time = first_frame.get("session_time", 0.0)
    current_lap = _create_lap(db, session, current_lap_num)
    return _ImportState(
        session=session,
        current_lap=current_lap,
        current_lap_num=current_lap_num,
        lap_start_time=lap_start_time,
        sector_start_time=lap_start_time,
    )


def _handle_lap_transition(db: DBSession, state: _ImportState, data: dict[str, Any]) -> None:
    """Close the wrapped lap and its final sector, then open the next lap."""
    actual_lap_time = state.lap_last_lap_time - state.lap_start_time

    if actual_lap_time < MIN_VALID_LAP_TIME_S or actual_lap_time == 0.0:
        state.current_lap.lap_time = -1.0
    else:
        state.current_lap.lap_time = actual_lap_time

    db.flush()
    current_sector_time = state.lap_last_lap_time - state.sector_start_time
    _create_sector(
        db,
        lap=state.current_lap,
        sector_number=state.current_sector_id,
        sector_time=current_sector_time,
    )

    iracing_lap = data.get("lap")
    if iracing_lap is not None and iracing_lap > state.current_lap_num:
        new_lap_num = iracing_lap
    else:
        new_lap_num = state.current_lap_num + 1
    new_lap = _create_lap(db, state.session, new_lap_num)

    state.current_lap = new_lap
    state.current_sector_id = 0
    state.sector_start_time = state.lap_last_lap_time
    state.current_lap_num = new_lap_num
    state.lap_start_time = state.lap_last_lap_time


def _maybe_record_sector_split(
    db: DBSession,
    state: _ImportState,
    sectors: list[dict[str, Any]],
    session_time: float,
    lap_dist_pct: float,
) -> None:
    """Record a sector split when the frame crosses the next sector boundary."""
    next_sector_id = state.current_sector_id + 1
    if len(sectors) <= 1 or next_sector_id >= len(sectors):
        return

    next_sector_start_time = sectors[next_sector_id]["SectorStartPct"]
    if lap_dist_pct < next_sector_start_time:
        return

    _create_sector(
        db,
        lap=state.current_lap,
        sector_number=state.current_sector_id,
        sector_time=session_time - state.sector_start_time,
    )
    state.current_sector_id = next_sector_id
    state.sector_start_time = session_time


def _process_frame(
    db: DBSession, state: _ImportState, sectors: list[dict[str, Any]], data: dict[str, Any]
) -> float:
    """Advance lap/sector tracking for one frame and return its session time."""
    session_time: float = data.get("session_time", 0.0)
    lap_dist_pct: float = data.get("lap_dist_pct", 0.0)

    if state.last_lap_dist_pct > LAP_WRAP_FROM and lap_dist_pct < LAP_WRAP_TO:
        _handle_lap_transition(db, state, data)

    _maybe_record_sector_split(db, state, sectors, session_time, lap_dist_pct)

    state.last_lap_dist_pct = lap_dist_pct
    state.lap_last_lap_time = session_time
    return session_time


def _flush_batch(db: DBSession, batch: list[Telemetry]) -> None:
    db.add_all(batch)
    db.flush()
    batch.clear()


def _finalize_import(db: DBSession, state: _ImportState, batch: list[Telemetry]) -> None:
    """Mark an unfinished final lap as invalid, write leftover rows and commit."""
    if state.current_lap.lap_time == 0.0:
        state.current_lap.lap_time = -1.0
        db.flush()

    if len(batch) > 0:
        db.add_all(batch)

    state.session.duration_seconds = state.lap_last_lap_time
    db.commit()
    logger.info("Import completed!")


def import_ibt_to_db(
    file_path: str,
    db_session_factory: Callable[[], DBSession],
    progress_callback: Callable[[int, int], Any] | None = None,
) -> bool:
    reader = IBTReader(file_path=file_path)
    db = db_session_factory()

    file_hash = get_file_hash(file_path)
    existing_session = db.query(RacingSession).filter_by(file_hash=file_hash).first()
    if existing_session:
        logger.info("Skipping %s - already imported (Hash: %s)", file_path, file_hash)
        db.close()
        reader.close()
        return False

    pbar = None
    try:
        metadata = _extract_session_metadata(reader)
        sectors: list[dict[str, Any]] = getattr(reader, "sectors", [])

        player = _get_or_create_player(db, metadata.player_name)
        current_session = _create_session(
            db,
            int(player.id),
            metadata.track_name,
            metadata.car_name,
            file_hash,
            metadata.redline_rpm,
            metadata.track_length,
        )
        db.flush()

        # Read first frame to determine initial iRacing lap number (0 for Outlap, 1 for Lap 1)
        first_data = reader.read()
        if first_data is None:
            return False

        state = _start_first_lap(db, current_session, first_data)

        total_samples: int = getattr(reader, "num_samples", 0)
        pbar = tqdm(total=total_samples, desc="Importing IBT telemetry", unit="frames")

        batch: list[Telemetry] = []
        frames_processed = 0
        data = first_data

        while data is not None:
            pbar.update(1)
            frames_processed += 1

            if progress_callback and frames_processed % PROGRESS_EVERY == 0:
                progress_callback(frames_processed, total_samples)

            session_time = _process_frame(db, state, sectors, data)
            batch.append(_build_telemetry(int(state.current_lap.id), session_time, data))

            if len(batch) >= BATCH_SIZE:
                _flush_batch(db, batch)

            data = reader.read()

        _finalize_import(db, state, batch)
        return True

    except Exception as e:
        db.rollback()
        logger.error("Import failed: %s", e, exc_info=True)
        raise

    finally:
        if pbar:
            pbar.close()
        db.close()
        reader.close()
