import { describe, it, expect } from 'vitest';
import {
  isCompleteLap,
  hasCompleteLap,
  getSessionBestTime,
  getPlayerBestTime,
  collectUniqueFilters,
  filterAndSortPlayers,
  findActivePlayerId,
  resolveEffectiveOpenPlayerId,
  getNextPlayerOverride,
  findAutoSelectLap,
  getSidebarRouteFlags,
  getDrawerHeader,
  SIDEBAR_NAV_ITEMS,
  getToggleActionTitle,
} from './sidebarModel';

const makePlayers = () => [
  {
    id: 1,
    name: 'Max Verstappen',
    sessions: [
      {
        id: 10,
        track_name: 'Spa-Francorchamps',
        car_name: 'Porsche 911 GT3 R',
        laps: [
          { id: 100, lap_number: 0, lap_time: 0 },
          { id: 101, lap_number: 1, lap_time: 138.45 },
          { id: 102, lap_number: 2, lap_time: 137.2 },
        ],
      },
      {
        id: 12,
        track_name: 'Monza',
        car_name: 'Ferrari 296 GT3',
        laps: [
          { id: 120, lap_number: 1, lap_time: 108.1 },
          { id: 121, lap_number: 2, lap_time: 107.4 },
        ],
      },
    ],
  },
  {
    id: 2,
    name: 'Lewis Hamilton',
    sessions: [
      {
        id: 11,
        track_name: 'Silverstone',
        car_name: 'BMW M4 GT3',
        laps: [
          { id: 110, lap_number: 1, lap_time: 95.0 },
          { id: 111, lap_number: 2, lap_time: 94.2 },
        ],
      },
      {
        id: 13,
        track_name: 'Spa-Francorchamps',
        car_name: 'Porsche 911 GT3 R',
        laps: [
          { id: 130, lap_number: 1, lap_time: 139.0 },
          { id: 131, lap_number: 2, lap_time: 138.2 },
        ],
      },
    ],
  },
];

describe('sidebarModel', () => {
  describe('lap validity and best times', () => {
    it('treats only laps with positive lap number and time as complete', () => {
      expect(isCompleteLap({ lap_number: 1, lap_time: 90.5 })).toBe(true);
      expect(isCompleteLap({ lap_number: 0, lap_time: 0 })).toBe(false);
      expect(isCompleteLap({ lap_number: 1, lap_time: 0 })).toBe(false);
      expect(isCompleteLap({ lap_number: 0, lap_time: 12.3 })).toBe(false);
      expect(isCompleteLap(null)).toBe(false);
    });

    it('detects whether a session has at least one complete lap', () => {
      expect(hasCompleteLap({ laps: [{ lap_number: 0, lap_time: 0 }, { lap_number: 1, lap_time: 90 }] })).toBe(true);
      expect(hasCompleteLap({ laps: [{ lap_number: 0, lap_time: 0 }] })).toBe(false);
      expect(hasCompleteLap({ laps: [] })).toBe(false);
      expect(hasCompleteLap({})).toBe(false);
    });

    it('computes session and player best times from complete laps only', () => {
      const players = makePlayers();
      expect(getSessionBestTime(players[0].sessions[0])).toBe(137.2);
      expect(getSessionBestTime({ laps: [{ lap_number: 0, lap_time: 10 }] })).toBe(Infinity);
      expect(getSessionBestTime({})).toBe(Infinity);
      expect(getPlayerBestTime(players[0])).toBe(107.4);
      expect(getPlayerBestTime(players[1])).toBe(94.2);
      expect(getPlayerBestTime({ sessions: [] })).toBe(Infinity);
    });
  });

  describe('collectUniqueFilters', () => {
    it('collects unique players, tracks and cars from valid sessions only', () => {
      const players = [
        ...makePlayers(),
        {
          id: 3,
          name: 'No Valid Laps',
          sessions: [{ id: 20, track_name: 'Nurburgring', car_name: 'Audi R8', laps: [{ id: 200, lap_number: 0, lap_time: 0 }] }],
        },
        {
          id: 4,
          name: 'Unknown Car Driver',
          sessions: [{ id: 21, track_name: 'Spa-Francorchamps', laps: [{ id: 210, lap_number: 1, lap_time: 100 }] }],
        },
      ];

      expect(collectUniqueFilters(players)).toEqual({
        uniquePlayers: [
          { id: 1, name: 'Max Verstappen' },
          { id: 2, name: 'Lewis Hamilton' },
          { id: 4, name: 'Unknown Car Driver' },
        ],
        uniqueTracks: ['Monza', 'Silverstone', 'Spa-Francorchamps'],
        uniqueCars: ['BMW M4 GT3', 'Ferrari 296 GT3', 'Porsche 911 GT3 R'],
      });
    });

    it('handles empty input', () => {
      expect(collectUniqueFilters(null)).toEqual({ uniquePlayers: [], uniqueTracks: [], uniqueCars: [] });
    });
  });

  describe('filterAndSortPlayers', () => {
    it('returns an empty list for empty input', () => {
      expect(filterAndSortPlayers([], {})).toEqual([]);
      expect(filterAndSortPlayers(null)).toEqual([]);
    });

    it('drops sessions without complete laps and sorts newest by default without mutating input', () => {
      const players = makePlayers();
      players[0].sessions.push({
        id: 14,
        track_name: 'Outlap Only',
        car_name: 'Ghost Car',
        laps: [{ id: 140, lap_number: 0, lap_time: 0 }],
      });

      const result = filterAndSortPlayers(players, {});

      expect(result).toHaveLength(2);
      expect(result[0].sessions.map(s => s.id)).toEqual([12, 10]);
      expect(result[1].sessions.map(s => s.id)).toEqual([13, 11]);
      expect(result[0].id).toBe(1);
      expect(result[0].name).toBe('Max Verstappen');
      // Original inputs are untouched
      expect(players[0].sessions.map(s => s.id)).toEqual([10, 12, 14]);
    });

    it('sorts sessions oldest first', () => {
      const result = filterAndSortPlayers(makePlayers(), { sortBy: 'oldest' });

      expect(result[0].sessions.map(s => s.id)).toEqual([10, 12]);
      expect(result[1].sessions.map(s => s.id)).toEqual([11, 13]);
    });

    it('sorts sessions and players by fastest best lap', () => {
      const result = filterAndSortPlayers(makePlayers(), { sortBy: 'fastest' });

      expect(result.map(p => p.id)).toEqual([2, 1]);
      expect(result[0].sessions.map(s => s.id)).toEqual([11, 13]);
      expect(result[1].sessions.map(s => s.id)).toEqual([12, 10]);
    });

    it('filters by player, track and car', () => {
      const players = makePlayers();
      players[0].sessions.push({
        id: 15,
        track_name: 'Nordschleife',
        laps: [{ id: 150, lap_number: 1, lap_time: 500 }],
      });

      expect(filterAndSortPlayers(players, { filterPlayer: '2' }).map(p => p.id)).toEqual([2]);
      expect(filterAndSortPlayers(players, { filterPlayer: 1 }).map(p => p.id)).toEqual([1]);

      const byTrack = filterAndSortPlayers(players, { filterTrack: 'Spa-Francorchamps' });
      expect(byTrack.map(p => p.id)).toEqual([1, 2]);
      expect(byTrack[0].sessions.map(s => s.id)).toEqual([10]);
      expect(byTrack[1].sessions.map(s => s.id)).toEqual([13]);

      const byCar = filterAndSortPlayers(players, { filterCar: 'BMW M4 GT3' });
      expect(byCar.map(p => p.id)).toEqual([2]);
      expect(byCar[0].sessions.map(s => s.id)).toEqual([11]);

      // Sessions without car_name are matched as 'Unknown Car'
      const unknownCar = filterAndSortPlayers(players, { filterCar: 'Unknown Car' });
      expect(unknownCar.map(p => p.id)).toEqual([1]);
      expect(unknownCar[0].sessions.map(s => s.id)).toEqual([15]);
    });

    it('searches driver, track and car case-insensitively and trims whitespace', () => {
      const players = makePlayers();

      const byDriver = filterAndSortPlayers(players, { searchQuery: '  hamilton ' });
      expect(byDriver.map(p => p.id)).toEqual([2]);
      expect(byDriver[0].sessions.map(s => s.id)).toEqual([13, 11]);

      const byTrack = filterAndSortPlayers(players, { searchQuery: 'MONZA' });
      expect(byTrack.map(p => p.id)).toEqual([1]);
      expect(byTrack[0].sessions.map(s => s.id)).toEqual([12]);

      const byCar = filterAndSortPlayers(players, { searchQuery: 'bmw' });
      expect(byCar.map(p => p.id)).toEqual([2]);
      expect(byCar[0].sessions.map(s => s.id)).toEqual([11]);

      const noMatch = filterAndSortPlayers(players, { searchQuery: 'nonexistent' });
      expect(noMatch).toEqual([]);
    });

    it('combines filters and returns no players when nothing matches', () => {
      const players = makePlayers();
      const result = filterAndSortPlayers(players, {
        filterPlayer: '1',
        filterTrack: 'Monza',
        filterCar: 'Ferrari 296 GT3',
        sortBy: 'oldest',
      });

      expect(result.map(p => p.id)).toEqual([1]);
      expect(result[0].sessions.map(s => s.id)).toEqual([12]);

      expect(filterAndSortPlayers(players, { filterPlayer: '1', filterTrack: 'Silverstone' })).toEqual([]);
    });
  });

  describe('active player and accordion helpers', () => {
    it('finds the player owning the selected lap', () => {
      const players = makePlayers();
      expect(findActivePlayerId(players, 131)).toBe(2);
      expect(findActivePlayerId(players, 121)).toBe(1);
      expect(findActivePlayerId(players, 999)).toBeNull();
      expect(findActivePlayerId(players, null)).toBeNull();
      expect(findActivePlayerId([], 131)).toBeNull();
    });

    it('resolves effective open player from override or active player', () => {
      expect(resolveEffectiveOpenPlayerId(null, 131, 2)).toBe(2);
      expect(resolveEffectiveOpenPlayerId({ selectedLapId: 131, value: 1 }, 131, 2)).toBe(1);
      expect(resolveEffectiveOpenPlayerId({ selectedLapId: 131, value: 'closed' }, 131, 2)).toBeNull();
      // Stale overrides for a previous selected lap are ignored
      expect(resolveEffectiveOpenPlayerId({ selectedLapId: 130, value: 'closed' }, 131, 2)).toBe(2);
      expect(resolveEffectiveOpenPlayerId({ selectedLapId: 130, value: 1 }, 131, null)).toBeNull();
    });

    it('toggles a player accordion override', () => {
      expect(getNextPlayerOverride(131, 2, 2)).toEqual({ selectedLapId: 131, value: 'closed' });
      expect(getNextPlayerOverride(131, 2, 1)).toEqual({ selectedLapId: 131, value: 1 });
      expect(getNextPlayerOverride(131, null, 1)).toEqual({ selectedLapId: 131, value: 1 });
    });
  });

  describe('findAutoSelectLap', () => {
    it('picks the first complete lap of the latest session with complete laps', () => {
      const players = makePlayers();
      // Session 14 is newer but only contains outlaps, so session 13 wins
      players[1].sessions.push({
        id: 14,
        track_name: 'Outlap Only',
        car_name: 'Ghost Car',
        laps: [{ id: 140, lap_number: 0, lap_time: 0 }],
      });

      expect(findAutoSelectLap(players, null)).toEqual({
        id: 130,
        lap_number: 1,
        lap_time: 139.0,
        player_id: 2,
        track_name: 'Spa-Francorchamps',
        car_name: 'Porsche 911 GT3 R',
      });
    });

    it('picks the lowest lap number among valid laps of that session', () => {
      const players = [
        {
          id: 7,
          name: 'Driver',
          sessions: [
            {
              id: 70,
              track_name: 'Monza',
              car_name: 'GT3',
              laps: [
                { id: 701, lap_number: 3, lap_time: 100 },
                { id: 702, lap_number: 1, lap_time: 102 },
                { id: 703, lap_number: 2, lap_time: 99 },
              ],
            },
          ],
        },
      ];

      expect(findAutoSelectLap(players, null)).toMatchObject({ id: 702, lap_number: 1, player_id: 7 });
    });

    it('returns null when a lap is already selected or no valid lap exists', () => {
      const players = makePlayers();
      expect(findAutoSelectLap(players, 131)).toBeNull();
      expect(findAutoSelectLap([], null)).toBeNull();
      expect(findAutoSelectLap([{ id: 1, name: 'Empty', sessions: [{ id: 1, laps: [] }] }], null)).toBeNull();
    });
  });

  describe('routes, drawer headings and navigation', () => {
    it('derives route flags from the pathname', () => {
      expect(getSidebarRouteFlags('/history')).toEqual({
        isHistory: true, isLive: false, isTracks: false, isSystem: false, hasDrawerContent: true,
      });
      expect(getSidebarRouteFlags('/live')).toEqual({
        isHistory: false, isLive: true, isTracks: false, isSystem: false, hasDrawerContent: true,
      });
      expect(getSidebarRouteFlags('/tracks')).toEqual({
        isHistory: false, isLive: false, isTracks: true, isSystem: false, hasDrawerContent: false,
      });
      expect(getSidebarRouteFlags('/tracks/monza')).toEqual({
        isHistory: false, isLive: false, isTracks: true, isSystem: false, hasDrawerContent: false,
      });
      expect(getSidebarRouteFlags('/system')).toEqual({
        isHistory: false, isLive: false, isTracks: false, isSystem: true, hasDrawerContent: true,
      });
      expect(getSidebarRouteFlags('/')).toEqual({
        isHistory: false, isLive: false, isTracks: false, isSystem: false, hasDrawerContent: false,
      });
      expect(getSidebarRouteFlags()).toEqual({
        isHistory: false, isLive: false, isTracks: false, isSystem: false, hasDrawerContent: false,
      });
    });

    it('derives drawer title and subtitle', () => {
      expect(getDrawerHeader({ isHistory: true })).toEqual({
        title: 'Telemetry History',
        subtitle: 'Session & Lap Selection',
      });
      expect(getDrawerHeader({ isLive: true })).toEqual({
        title: 'Live Telemetry',
        subtitle: 'Real-time Stream & Diagnostics',
      });
      expect(getDrawerHeader({ isSystem: true })).toEqual({
        title: 'System Settings',
        subtitle: 'Hardware & Preferences',
      });
      expect(getDrawerHeader({})).toEqual({ title: '', subtitle: '' });
      expect(getDrawerHeader()).toEqual({ title: '', subtitle: '' });
    });

    it('defines rail navigation items and toggle labels', () => {
      expect(SIDEBAR_NAV_ITEMS).toEqual([
        { key: 'history', path: '/history', title: 'History', activeKey: 'isHistory', divider: true },
        { key: 'live', path: '/live', title: 'Live Telemetry', activeKey: 'isLive' },
        { key: 'tracks', path: '/tracks', title: 'Circuit Gallery', activeKey: 'isTracks' },
        { key: 'system', path: '/system', title: 'System & Parameters', activeKey: 'isSystem' },
      ]);
      expect(getToggleActionTitle(true)).toBe('Collapse Side Menu');
      expect(getToggleActionTitle(false)).toBe('Expand Side Menu');
    });
  });
});
