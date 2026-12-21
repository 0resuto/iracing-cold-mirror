export function isCompleteLap(lap) {
  return Boolean(lap) && lap.lap_number > 0 && lap.lap_time > 0;
}

export function hasCompleteLap(session) {
  return (session?.laps || []).some(isCompleteLap);
}

export function getSessionBestTime(session) {
  let best = Infinity;
  (session?.laps || []).forEach(l => {
    if (isCompleteLap(l) && l.lap_time < best) best = l.lap_time;
  });
  return best;
}

export function getPlayerBestTime(player) {
  return Math.min(...(player?.sessions || []).map(getSessionBestTime));
}

export function collectUniqueFilters(rawPlayers) {
  const playersList = [];
  const tracksSet = new Set();
  const carsSet = new Set();

  (rawPlayers || []).forEach(p => {
    const validSessions = (p.sessions || []).filter(hasCompleteLap);
    if (validSessions.length > 0) {
      playersList.push({ id: p.id, name: p.name });
      validSessions.forEach(s => {
        if (s.track_name) tracksSet.add(s.track_name);
        if (s.car_name) carsSet.add(s.car_name);
      });
    }
  });

  return {
    uniquePlayers: playersList,
    uniqueTracks: Array.from(tracksSet).sort(),
    uniqueCars: Array.from(carsSet).sort(),
  };
}

export function filterAndSortPlayers(rawPlayers, {
  searchQuery = '',
  filterPlayer = 'all',
  filterTrack = 'all',
  filterCar = 'all',
  sortBy = 'newest',
} = {}) {
  if (!rawPlayers || rawPlayers.length === 0) return [];

  const q = searchQuery.trim().toLowerCase();

  let filtered = rawPlayers.map(p => {
    if (filterPlayer !== 'all' && String(p.id) !== String(filterPlayer)) {
      return null;
    }

    let sessions = (p.sessions || []).filter(s => {
      if (!hasCompleteLap(s)) return false;
      if (filterTrack !== 'all' && s.track_name !== filterTrack) return false;
      if (filterCar !== 'all' && (s.car_name || 'Unknown Car') !== filterCar) return false;

      if (q) {
        const matchDriver = p.name.toLowerCase().includes(q);
        const matchTrack = (s.track_name || '').toLowerCase().includes(q);
        const matchCar = (s.car_name || '').toLowerCase().includes(q);
        if (!matchDriver && !matchTrack && !matchCar) return false;
      }

      return true;
    });

    if (sessions.length === 0) return null;

    sessions = [...sessions].sort((a, b) => {
      if (sortBy === 'fastest') {
        return getSessionBestTime(a) - getSessionBestTime(b);
      }
      if (sortBy === 'oldest') {
        return (a.id || 0) - (b.id || 0);
      }
      return (b.id || 0) - (a.id || 0);
    });

    return { ...p, sessions };
  }).filter(Boolean);

  if (sortBy === 'fastest') {
    filtered.sort((a, b) => getPlayerBestTime(a) - getPlayerBestTime(b));
  }

  return filtered;
}

export function findActivePlayerId(rawPlayers = [], selectedLapId) {
  if (selectedLapId && rawPlayers?.length > 0) {
    const playerWithLap = rawPlayers.find(p =>
      p.sessions?.some(s => s.laps?.some(l => l.id === selectedLapId))
    );
    return playerWithLap ? playerWithLap.id : null;
  }
  return null;
}

export function resolveEffectiveOpenPlayerId(playerOverride, selectedLapId, activePlayerId) {
  if (playerOverride && playerOverride.selectedLapId === selectedLapId) {
    return playerOverride.value === 'closed' ? null : playerOverride.value;
  }
  return activePlayerId;
}

export function getNextPlayerOverride(selectedLapId, effectiveOpenPlayerId, playerId) {
  return {
    selectedLapId,
    value: effectiveOpenPlayerId === playerId ? 'closed' : playerId,
  };
}

export function findAutoSelectLap(rawPlayers, selectedLapId) {
  const players = rawPlayers || [];
  if (players.length === 0 || selectedLapId) return null;

  let latestSession = null;
  let targetPlayer = null;

  for (const player of players) {
    for (const session of (player.sessions || [])) {
      const validLaps = (session.laps || []).filter(isCompleteLap);
      if (validLaps.length > 0) {
        if (!latestSession || (session.id || 0) > (latestSession.id || 0)) {
          latestSession = session;
          targetPlayer = player;
        }
      }
    }
  }

  if (!latestSession || !targetPlayer) return null;

  const validLaps = (latestSession.laps || [])
    .filter(isCompleteLap)
    .sort((a, b) => a.lap_number - b.lap_number);

  if (validLaps.length === 0) return null;

  return {
    ...validLaps[0],
    player_id: targetPlayer.id,
    track_name: latestSession.track_name,
    car_name: latestSession.car_name,
  };
}

export function getSidebarRouteFlags(pathname = '') {
  const path = pathname || '';
  const isHistory = path === '/history';
  const isLive = path === '/live';
  const isTracks = path.startsWith('/tracks');
  const isSystem = path === '/system';

  return {
    isHistory,
    isLive,
    isTracks,
    isSystem,
    hasDrawerContent: isHistory || isLive || isSystem,
  };
}

export function getDrawerHeader({ isHistory = false, isLive = false, isSystem = false } = {}) {
  if (isHistory) {
    return { title: 'Telemetry History', subtitle: 'Session & Lap Selection' };
  }
  if (isLive) {
    return { title: 'Live Telemetry', subtitle: 'Real-time Stream & Diagnostics' };
  }
  if (isSystem) {
    return { title: 'System Settings', subtitle: 'Hardware & Preferences' };
  }
  return { title: '', subtitle: '' };
}

export const SIDEBAR_NAV_ITEMS = [
  { key: 'history', path: '/history', title: 'History', activeKey: 'isHistory', divider: true },
  { key: 'live', path: '/live', title: 'Live Telemetry', activeKey: 'isLive' },
  { key: 'tracks', path: '/tracks', title: 'Circuit Gallery', activeKey: 'isTracks' },
  { key: 'system', path: '/system', title: 'System & Parameters', activeKey: 'isSystem' },
];

export function getToggleActionTitle(isDrawerOpen) {
  return isDrawerOpen ? 'Collapse Side Menu' : 'Expand Side Menu';
}
