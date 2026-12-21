import { formatSessionTime } from './utils';

export const MOBILE_STEPS = {
  SESSIONS: 'sessions',
  LAPS: 'laps'
};

export const SORT_OPTIONS = [
  { value: 'newest', label: 'Sort: Newest First' },
  { value: 'oldest', label: 'Sort: Oldest First' },
  { value: 'fastest', label: 'Sort: Fastest Lap' },
  { value: 'track_asc', label: 'Sort: Track (A-Z)' }
];

// A lap counts as "valid" (timed, non-outlap) when both its number and time are positive
export const isValidLap = (lap) => lap.lap_number > 0 && lap.lap_time > 0;

// Outlaps are laps with no lap number (formation/out lap) or no positive lap time
export const isOutlapLap = (lap) => lap.lap_number === 0 || lap.lap_time <= 0;

export const getLapLabel = (lap) => (lap.lap_number === 0 ? 'Outlap' : `Lap ${lap.lap_number}`);

// Normalize all players/sessions into a flat tabular dataset
export function buildSessionRows(rawPlayers) {
  const list = [];

  (rawPlayers || []).forEach(player => {
    (player.sessions || []).forEach(session => {
      const laps = session.laps || [];
      const validLaps = laps.filter(isValidLap);

      let bestLap = null;
      let bestTime = Infinity;
      validLaps.forEach(l => {
        if (l.lap_time < bestTime) {
          bestTime = l.lap_time;
          bestLap = l;
        }
      });

      const { date, timeRange } = formatSessionTime(
        session.start_time,
        session.duration_seconds,
        session.created_at
      );

      list.push({
        id: session.id,
        rawSession: session,
        player,
        playerId: player.id,
        playerName: player.name,
        trackName: session.track_name || 'Unknown Track',
        carName: session.car_name || 'Unknown Car',
        startTime: session.start_time || session.created_at,
        date,
        timeRange,
        lapsCount: laps.length,
        validLapsCount: validLaps.length,
        bestLap,
        bestTime: bestTime === Infinity ? null : bestTime,
        laps
      });
    });
  });

  return list;
}

// Unique sorted filter lists derived from the session rows
export function deriveFilterOptions(sessions) {
  const tracks = new Set();
  const drivers = new Set();
  const cars = new Set();

  (sessions || []).forEach(s => {
    if (s.trackName) tracks.add(s.trackName);
    if (s.playerName) drivers.add(s.playerName);
    if (s.carName) cars.add(s.carName);
  });

  return {
    trackOptions: Array.from(tracks).sort(),
    driverOptions: Array.from(drivers).sort(),
    carOptions: Array.from(cars).sort()
  };
}

// Options for custom Select dropdowns
export function buildFilterSelectOptions({ trackOptions = [], driverOptions = [], carOptions = [] } = {}) {
  return {
    trackSelectOptions: [
      { value: 'all', label: `All Tracks (${trackOptions.length})` },
      ...trackOptions.map(t => ({ value: t, label: t }))
    ],
    driverSelectOptions: [
      { value: 'all', label: `All Drivers (${driverOptions.length})` },
      ...driverOptions.map(d => ({ value: d, label: d }))
    ],
    carSelectOptions: [
      { value: 'all', label: `All Cars (${carOptions.length})` },
      ...carOptions.map(c => ({ value: c, label: c }))
    ],
    sortSelectOptions: SORT_OPTIONS
  };
}

export function hasActiveFilters({
  searchQuery = '',
  filterTrack = 'all',
  filterDriver = 'all',
  filterCar = 'all'
} = {}) {
  return Boolean(searchQuery || filterTrack !== 'all' || filterDriver !== 'all' || filterCar !== 'all');
}

// Filter sessions by track/driver/car select values and a free-text search over track, driver and car
export function filterSessions(sessions, {
  searchQuery = '',
  filterTrack = 'all',
  filterDriver = 'all',
  filterCar = 'all'
} = {}) {
  const q = searchQuery.trim().toLowerCase();

  return (sessions || []).filter(s => {
    if (filterTrack !== 'all' && s.trackName !== filterTrack) return false;
    if (filterDriver !== 'all' && s.playerName !== filterDriver) return false;
    if (filterCar !== 'all' && s.carName !== filterCar) return false;

    if (q) {
      const matchTrack = s.trackName.toLowerCase().includes(q);
      const matchDriver = s.playerName.toLowerCase().includes(q);
      const matchCar = s.carName.toLowerCase().includes(q);
      if (!matchTrack && !matchDriver && !matchCar) return false;
    }

    return true;
  });
}

export function compareSessions(a, b, sortBy) {
  if (sortBy === 'newest') {
    return new Date(b.startTime || 0) - new Date(a.startTime || 0);
  }
  if (sortBy === 'oldest') {
    return new Date(a.startTime || 0) - new Date(b.startTime || 0);
  }
  if (sortBy === 'fastest') {
    return (a.bestTime || Infinity) - (b.bestTime || Infinity);
  }
  if (sortBy === 'track_asc') {
    return a.trackName.localeCompare(b.trackName);
  }
  return 0;
}

export function sortSessions(sessions, sortBy) {
  return [...(sessions || [])].sort((a, b) => compareSessions(a, b, sortBy));
}

export function filterAndSortSessions(sessions, filters, sortBy) {
  return sortSessions(filterSessions(sessions, filters), sortBy);
}

// Derive active session ID: user-selected, or matched to current selectedLap, or first filtered item
export function getActiveSessionId(filteredSessions, selectedLap, userSelectedSessionId) {
  if (userSelectedSessionId && filteredSessions.some(s => s.id === userSelectedSessionId)) {
    return userSelectedSessionId;
  }
  if (selectedLap) {
    const match = filteredSessions.find(s => s.laps.some(l => l.id === selectedLap.id));
    if (match) return match.id;
  }
  return filteredSessions[0]?.id || null;
}

// Laps list of active session (valid laps only unless outlaps are enabled), ordered by lap number
export function getActiveSessionLaps(activeSession, showOutlaps) {
  if (!activeSession) return [];
  let laps = activeSession.laps || [];
  if (!showOutlaps) {
    laps = laps.filter(isValidLap);
  }
  return [...laps].sort((a, b) => a.lap_number - b.lap_number);
}

export function sessionHasCurrentLap(session, selectedLap) {
  return Boolean(selectedLap && (session.laps || []).some(l => l.id === selectedLap.id));
}

// Desktop session row state
export function getSessionRowMeta(session, activeSessionId, selectedLap) {
  return {
    isActive: session.id === activeSessionId,
    hasCurrentLap: sessionHasCurrentLap(session, selectedLap)
  };
}

// Shared (desktop table + mobile list) state for a single lap row
export function getLapRowMeta(lap, activeSession, selectedLap) {
  const isSelected = selectedLap?.id === lap.id;
  const isBest = activeSession?.bestLap?.id === lap.id;
  const isOutlap = isOutlapLap(lap);
  const delta = activeSession?.bestTime && lap.lap_time > 0
    ? (lap.lap_time - activeSession.bestTime)
    : null;

  return { isSelected, isBest, isOutlap, delta };
}

// Payload stored in the app store when a lap is loaded
export function buildSelectedLap(lap, session) {
  if (!lap || !session) return null;
  return {
    ...lap,
    player_id: session.playerId,
    track_name: session.trackName,
    car_name: session.carName
  };
}

// Mobile drill-down step transitions: sessions -> laps on tap, laps -> sessions on back
export function mobileStepReducer(step, action) {
  switch (action?.type) {
    case 'select-session':
      return MOBILE_STEPS.LAPS;
    case 'back':
      return MOBILE_STEPS.SESSIONS;
    default:
      return step;
  }
}
