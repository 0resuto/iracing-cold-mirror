import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { SessionSelectModal } from './SessionSelectModal';
import { formatLapTime } from './utils';
import {
  MOBILE_STEPS,
  buildSessionRows,
  deriveFilterOptions,
  buildFilterSelectOptions,
  hasActiveFilters,
  filterSessions,
  sortSessions,
  filterAndSortSessions,
  getActiveSessionId,
  getActiveSessionLaps,
  sessionHasCurrentLap,
  getSessionRowMeta,
  getLapRowMeta,
  getLapLabel,
  buildSelectedLap,
  mobileStepReducer
} from './sessionSelectUtils';
import { useAppStore } from '../../store/useAppStore';
import * as queries from '../../api/queries';

vi.mock('../../api/queries', () => ({
  useHistoryQuery: vi.fn(),
}));

const mockPlayers = [
  {
    id: 1,
    name: 'Max Verstappen',
    sessions: [
      {
        id: 101,
        track_name: 'Spa-Francorchamps',
        car_name: 'Porsche 911 GT3 R',
        start_time: '2026-09-01T12:00:00Z',
        duration_seconds: 1200,
        laps: [
          { id: 1001, lap_number: 0, lap_time: 0 },
          { id: 1002, lap_number: 1, lap_time: 138.45 },
          { id: 1003, lap_number: 2, lap_time: 137.20 },
        ],
      },
      {
        id: 102,
        track_name: 'Monza',
        car_name: 'Ferrari 296 GT3',
        start_time: '2026-09-02T15:00:00Z',
        duration_seconds: 900,
        laps: [
          { id: 1004, lap_number: 1, lap_time: 108.10 },
        ],
      },
    ],
  },
  {
    id: 2,
    name: 'Lewis Hamilton',
    sessions: [
      {
        id: 103,
        track_name: 'Silverstone',
        car_name: 'Ferrari 296 GT3',
        start_time: '2026-08-28T10:00:00Z',
        duration_seconds: 600,
        laps: [
          { id: 1005, lap_number: 0, lap_time: 0 },
          {
            id: 1006,
            lap_number: 1,
            lap_time: 90.50,
            sectors: [
              { id: 1, sector_number: 1, sector_time: 30.5 },
              { id: 2, sector_number: 2, sector_time: 30.0 },
              { id: 3, sector_number: 3, sector_time: 30.0 },
            ],
          },
          { id: 1007, lap_number: 2, lap_time: 89.20 },
          { id: 1008, lap_number: 3, lap_time: 0 },
        ],
      },
    ],
  },
];

const sessionRows = buildSessionRows(mockPlayers);

// Open a custom Select trigger and pick an option from its portaled menu
function selectDropdownOption(triggerName, optionLabel) {
  fireEvent.click(screen.getByRole('button', { name: triggerName }));
  const menu = document.body.lastElementChild;
  fireEvent.click(within(menu).getByText(optionLabel));
}

// Track names in the desktop sessions master table, top to bottom
function getDesktopSessionTracks() {
  const panel = screen.getByText('Recorded Sessions').closest('.rounded-xl');
  return Array.from(panel.querySelectorAll('tbody tr'))
    .map(tr => tr.querySelector('td span[title]').getAttribute('title'));
}

function getLapsPanel() {
  return screen.getByText('Laps in Session').closest('.rounded-xl');
}

function getLapsPanelRowLabels(panel) {
  return Array.from(panel.querySelectorAll('tbody tr'))
    .map(tr => tr.querySelector('td span').textContent);
}

function getMobileContainer() {
  return screen.getByText('Tap session to see laps').closest('div.md\\:hidden');
}

function getMobileCards() {
  return within(getMobileContainer())
    .queryAllByText(/recorded laps/i)
    .map(el => el.closest('.cursor-pointer'));
}

describe('sessionSelectUtils', () => {
  describe('buildSessionRows', () => {
    it('flattens players and sessions into rows with lap stats', () => {
      const rows = buildSessionRows(mockPlayers);
      expect(rows.map(r => r.id)).toEqual([101, 102, 103]);

      const spa = rows[0];
      const rawSpa = mockPlayers[0].sessions[0];
      expect(spa).toMatchObject({
        id: 101,
        rawSession: rawSpa,
        player: mockPlayers[0],
        playerId: 1,
        playerName: 'Max Verstappen',
        trackName: 'Spa-Francorchamps',
        carName: 'Porsche 911 GT3 R',
        startTime: '2026-09-01T12:00:00Z',
        lapsCount: 3,
        validLapsCount: 2,
        bestTime: 137.2,
      });
      expect(spa.bestLap).toBe(rawSpa.laps[2]);
      expect(spa.laps).toBe(rawSpa.laps);
      expect(spa.date).not.toBe('Session Date N/A');
      expect(spa.timeRange).toContain('–');
    });

    it('excludes outlaps (zero lap number or non-positive lap time) from best lap and counts', () => {
      const silverstone = sessionRows[2];
      expect(silverstone.lapsCount).toBe(4);
      expect(silverstone.validLapsCount).toBe(2);
      expect(silverstone.bestLap.id).toBe(1007);
      expect(silverstone.bestTime).toBe(89.2);
    });

    it('keeps the first lap when two valid laps share the best time', () => {
      const rows = buildSessionRows([
        {
          id: 7,
          name: 'Tester',
          sessions: [{
            id: 70,
            track_name: 'Track',
            car_name: 'Car',
            laps: [
              { id: 701, lap_number: 1, lap_time: 90 },
              { id: 702, lap_number: 2, lap_time: 90 },
            ],
          }],
        },
      ]);
      expect(rows[0].bestLap.id).toBe(701);
      expect(rows[0].bestTime).toBe(90);
    });

    it('returns null best lap and time when a session has no valid laps', () => {
      const rows = buildSessionRows([
        {
          id: 8,
          name: 'Tester',
          sessions: [{
            id: 80,
            track_name: 'Track',
            car_name: 'Car',
            laps: [
              { id: 801, lap_number: 0, lap_time: 10 },
              { id: 802, lap_number: 1, lap_time: 0 },
            ],
          }],
        },
      ]);
      expect(rows[0].validLapsCount).toBe(0);
      expect(rows[0].lapsCount).toBe(2);
      expect(rows[0].bestLap).toBeNull();
      expect(rows[0].bestTime).toBeNull();
    });

    it('applies defaults for missing track, car, laps and start time', () => {
      const rows = buildSessionRows([
        { id: 9, name: 'Tester', sessions: [{ id: 90, created_at: '2026-01-01T00:00:00Z' }] },
      ]);
      expect(rows[0]).toMatchObject({
        trackName: 'Unknown Track',
        carName: 'Unknown Car',
        startTime: '2026-01-01T00:00:00Z',
        lapsCount: 0,
        validLapsCount: 0,
        bestLap: null,
        bestTime: null,
        laps: [],
      });
    });

    it('tolerates empty or missing input', () => {
      expect(buildSessionRows(undefined)).toEqual([]);
      expect(buildSessionRows(null)).toEqual([]);
      expect(buildSessionRows([])).toEqual([]);
      expect(buildSessionRows([{ id: 1, name: 'No Sessions' }])).toEqual([]);
    });
  });

  describe('deriveFilterOptions', () => {
    it('derives sorted unique track, driver and car options', () => {
      expect(deriveFilterOptions(sessionRows)).toEqual({
        trackOptions: ['Monza', 'Silverstone', 'Spa-Francorchamps'],
        driverOptions: ['Lewis Hamilton', 'Max Verstappen'],
        carOptions: ['Ferrari 296 GT3', 'Porsche 911 GT3 R'],
      });
    });

    it('ignores empty values and missing input', () => {
      expect(deriveFilterOptions([
        { trackName: '', playerName: null, carName: 'Car B' },
        { trackName: 'Track A', playerName: 'Driver', carName: 'Car A' },
        { trackName: 'Track A', playerName: 'Driver', carName: 'Car B' },
      ])).toEqual({
        trackOptions: ['Track A'],
        driverOptions: ['Driver'],
        carOptions: ['Car A', 'Car B'],
      });
      expect(deriveFilterOptions(undefined)).toEqual({
        trackOptions: [],
        driverOptions: [],
        carOptions: [],
      });
    });
  });

  describe('buildFilterSelectOptions', () => {
    it('prefixes "all" options with option counts and keeps value/label pairs', () => {
      const {
        trackSelectOptions,
        driverSelectOptions,
        carSelectOptions,
        sortSelectOptions
      } = buildFilterSelectOptions(deriveFilterOptions(sessionRows));

      expect(trackSelectOptions).toEqual([
        { value: 'all', label: 'All Tracks (3)' },
        { value: 'Monza', label: 'Monza' },
        { value: 'Silverstone', label: 'Silverstone' },
        { value: 'Spa-Francorchamps', label: 'Spa-Francorchamps' },
      ]);
      expect(driverSelectOptions).toEqual([
        { value: 'all', label: 'All Drivers (2)' },
        { value: 'Lewis Hamilton', label: 'Lewis Hamilton' },
        { value: 'Max Verstappen', label: 'Max Verstappen' },
      ]);
      expect(carSelectOptions).toEqual([
        { value: 'all', label: 'All Cars (2)' },
        { value: 'Ferrari 296 GT3', label: 'Ferrari 296 GT3' },
        { value: 'Porsche 911 GT3 R', label: 'Porsche 911 GT3 R' },
      ]);
      expect(sortSelectOptions).toEqual([
        { value: 'newest', label: 'Sort: Newest First' },
        { value: 'oldest', label: 'Sort: Oldest First' },
        { value: 'fastest', label: 'Sort: Fastest Lap' },
        { value: 'track_asc', label: 'Sort: Track (A-Z)' },
      ]);
    });

    it('uses zero counts when called without options', () => {
      const options = buildFilterSelectOptions();
      expect(options.trackSelectOptions).toEqual([{ value: 'all', label: 'All Tracks (0)' }]);
      expect(options.driverSelectOptions).toEqual([{ value: 'all', label: 'All Drivers (0)' }]);
      expect(options.carSelectOptions).toEqual([{ value: 'all', label: 'All Cars (0)' }]);
    });
  });

  describe('hasActiveFilters', () => {
    it('is false for default or empty values', () => {
      expect(hasActiveFilters()).toBe(false);
      expect(hasActiveFilters({})).toBe(false);
      expect(hasActiveFilters({
        searchQuery: '',
        filterTrack: 'all',
        filterDriver: 'all',
        filterCar: 'all',
      })).toBe(false);
    });

    it('is true when any filter is set', () => {
      expect(hasActiveFilters({ searchQuery: 'monza' })).toBe(true);
      expect(hasActiveFilters({ filterTrack: 'Monza' })).toBe(true);
      expect(hasActiveFilters({ filterDriver: 'Lewis Hamilton' })).toBe(true);
      expect(hasActiveFilters({ filterCar: 'Ferrari 296 GT3' })).toBe(true);
    });
  });

  describe('filterSessions', () => {
    it('returns all sessions when filters are default or search is blank', () => {
      expect(filterSessions(sessionRows).map(r => r.id)).toEqual([101, 102, 103]);
      expect(filterSessions(sessionRows, { searchQuery: '   ' }).map(r => r.id)).toEqual([101, 102, 103]);
      expect(filterSessions(undefined).map(r => r.id)).toEqual([]);
    });

    it('filters by track, driver and car', () => {
      expect(filterSessions(sessionRows, { filterTrack: 'Spa-Francorchamps' }).map(r => r.id)).toEqual([101]);
      expect(filterSessions(sessionRows, { filterDriver: 'Lewis Hamilton' }).map(r => r.id)).toEqual([103]);
      expect(filterSessions(sessionRows, { filterCar: 'Ferrari 296 GT3' }).map(r => r.id)).toEqual([102, 103]);
      expect(filterSessions(sessionRows, { filterTrack: 'Monza', filterCar: 'Porsche 911 GT3 R' })).toEqual([]);
    });

    it('searches track, driver and car case-insensitively and trims the query', () => {
      expect(filterSessions(sessionRows, { searchQuery: 'MONZA' }).map(r => r.id)).toEqual([102]);
      expect(filterSessions(sessionRows, { searchQuery: '  hamilton ' }).map(r => r.id)).toEqual([103]);
      expect(filterSessions(sessionRows, { searchQuery: 'porsche' }).map(r => r.id)).toEqual([101]);
      expect(filterSessions(sessionRows, { searchQuery: 'ferrari' }).map(r => r.id)).toEqual([102, 103]);
      expect(filterSessions(sessionRows, { searchQuery: 'nope' })).toEqual([]);
    });

    it('combines search with dropdown filters', () => {
      expect(filterSessions(sessionRows, {
        searchQuery: 'ferrari',
        filterDriver: 'Max Verstappen',
      }).map(r => r.id)).toEqual([102]);
      expect(filterSessions(sessionRows, {
        searchQuery: 'hamilton',
        filterTrack: 'Spa-Francorchamps',
      })).toEqual([]);
    });
  });

  describe('sortSessions', () => {
    it('sorts newest first', () => {
      expect(sortSessions(sessionRows, 'newest').map(r => r.id)).toEqual([102, 101, 103]);
    });

    it('sorts oldest first', () => {
      expect(sortSessions(sessionRows, 'oldest').map(r => r.id)).toEqual([103, 101, 102]);
    });

    it('sorts fastest lap first and pushes sessions without a best time last', () => {
      const withNoLaps = [
        ...sessionRows,
        { id: 104, trackName: 'Empty', playerName: 'Nobody', carName: 'None', startTime: null, bestTime: null },
      ];
      expect(sortSessions(withNoLaps, 'fastest').map(r => r.id)).toEqual([103, 102, 101, 104]);
    });

    it('sorts by track name ascending', () => {
      expect(sortSessions(sessionRows, 'track_asc').map(r => r.id)).toEqual([102, 103, 101]);
    });

    it('keeps the original order for unknown sort keys and does not mutate the input', () => {
      const input = [...sessionRows];
      const result = sortSessions(input, 'unknown');
      expect(result.map(r => r.id)).toEqual([101, 102, 103]);
      expect(result).not.toBe(input);
      expect(input.map(r => r.id)).toEqual([101, 102, 103]);
    });
  });

  describe('filterAndSortSessions', () => {
    it('filters then sorts', () => {
      const filters = { filterCar: 'Ferrari 296 GT3' };
      expect(filterAndSortSessions(sessionRows, filters, 'oldest').map(r => r.id)).toEqual([103, 102]);
      expect(filterAndSortSessions(sessionRows, filters, 'newest').map(r => r.id)).toEqual([102, 103]);
    });
  });

  describe('getActiveSessionId', () => {
    const selectedMonzaLap = { id: 1004 };

    it('prefers the user-selected session when it is still visible', () => {
      expect(getActiveSessionId(sessionRows, null, 101)).toBe(101);
      expect(getActiveSessionId(sessionRows, selectedMonzaLap, 101)).toBe(101);
    });

    it('matches the session that owns the selected lap', () => {
      expect(getActiveSessionId(sessionRows, selectedMonzaLap, null)).toBe(102);
      expect(getActiveSessionId(sessionRows, { id: 1003 }, null)).toBe(101);
    });

    it('falls back to the first filtered session when there is no match, or null when empty', () => {
      expect(getActiveSessionId([sessionRows[0], sessionRows[2]], selectedMonzaLap, 102)).toBe(101);
      expect(getActiveSessionId(sessionRows, { id: 9999 }, null)).toBe(101);
      expect(getActiveSessionId(sessionRows, null, null)).toBe(101);
      expect(getActiveSessionId([], null, null)).toBeNull();
    });
  });

  describe('getActiveSessionLaps', () => {
    it('returns an empty list without an active session', () => {
      expect(getActiveSessionLaps(null, false)).toEqual([]);
      expect(getActiveSessionLaps(null, true)).toEqual([]);
    });

    it('hides outlaps by default and sorts laps by lap number', () => {
      const spaRaw = mockPlayers[0].sessions[0].laps;
      const session = { ...sessionRows[0], laps: [spaRaw[2], spaRaw[0], spaRaw[1]] };
      expect(getActiveSessionLaps(session, false).map(l => l.id)).toEqual([1002, 1003]);
      expect(getActiveSessionLaps(session, true).map(l => l.id)).toEqual([1001, 1002, 1003]);
      // original lap order is untouched
      expect(session.laps.map(l => l.id)).toEqual([1003, 1001, 1002]);
    });

    it('includes zero-time and zero-number laps when outlaps are shown', () => {
      expect(getActiveSessionLaps(sessionRows[2], false).map(l => l.id)).toEqual([1006, 1007]);
      expect(getActiveSessionLaps(sessionRows[2], true).map(l => l.id)).toEqual([1005, 1006, 1007, 1008]);
    });
  });

  describe('session row helpers', () => {
    it('identifies the active row and rows containing the selected lap', () => {
      expect(getSessionRowMeta(sessionRows[0], 101, { id: 1002 })).toEqual({
        isActive: true,
        hasCurrentLap: true,
      });
      expect(getSessionRowMeta(sessionRows[0], 102, null)).toEqual({
        isActive: false,
        hasCurrentLap: false,
      });
      expect(getSessionRowMeta(sessionRows[2], 103, { id: 1002 })).toEqual({
        isActive: true,
        hasCurrentLap: false,
      });
      expect(sessionHasCurrentLap(sessionRows[2], { id: 1007 })).toBe(true);
      expect(sessionHasCurrentLap(sessionRows[2], null)).toBe(false);
    });
  });

  describe('lap row helpers', () => {
    const silverstone = sessionRows[2];

    it('labels outlaps and numbered laps', () => {
      expect(getLapLabel({ lap_number: 0 })).toBe('Outlap');
      expect(getLapLabel({ lap_number: 3 })).toBe('Lap 3');
    });

    it('computes selected, best, outlap and delta state', () => {
      expect(getLapRowMeta(silverstone.laps[2], silverstone, { id: 1007 })).toEqual({
        isSelected: true,
        isBest: true,
        isOutlap: false,
        delta: 0,
      });

      const slowerMeta = getLapRowMeta(silverstone.laps[1], silverstone, { id: 1007 });
      expect(slowerMeta.isSelected).toBe(false);
      expect(slowerMeta.isBest).toBe(false);
      expect(slowerMeta.isOutlap).toBe(false);
      expect(slowerMeta.delta).toBeCloseTo(1.3, 5);

      expect(getLapRowMeta(silverstone.laps[0], silverstone, null)).toEqual({
        isSelected: false,
        isBest: false,
        isOutlap: true,
        delta: null,
      });
      expect(getLapRowMeta(silverstone.laps[3], silverstone, null)).toEqual({
        isSelected: false,
        isBest: false,
        isOutlap: true,
        delta: null,
      });
    });
  });

  describe('buildSelectedLap', () => {
    it('merges lap data with session metadata', () => {
      const lap = { id: 1003, lap_number: 2, lap_time: 137.2, sectors: [] };
      expect(buildSelectedLap(lap, sessionRows[0])).toEqual({
        id: 1003,
        lap_number: 2,
        lap_time: 137.2,
        sectors: [],
        player_id: 1,
        track_name: 'Spa-Francorchamps',
        car_name: 'Porsche 911 GT3 R',
      });
    });

    it('returns null when lap or session is missing', () => {
      expect(buildSelectedLap(null, sessionRows[0])).toBeNull();
      expect(buildSelectedLap({ id: 1 }, null)).toBeNull();
    });
  });

  describe('mobileStepReducer', () => {
    it('moves from sessions to laps on selection', () => {
      expect(mobileStepReducer(MOBILE_STEPS.SESSIONS, { type: 'select-session' })).toBe('laps');
    });

    it('moves back to sessions on back', () => {
      expect(mobileStepReducer(MOBILE_STEPS.LAPS, { type: 'back' })).toBe('sessions');
    });

    it('keeps the current step for unknown actions', () => {
      expect(mobileStepReducer('laps', { type: 'other' })).toBe('laps');
      expect(mobileStepReducer('sessions', undefined)).toBe('sessions');
    });
  });
});

describe('SessionSelectModal', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
    vi.clearAllMocks();
    queries.useHistoryQuery.mockReturnValue({
      data: mockPlayers,
      isLoading: false,
    });
  });

  it('formats lap time correctly', () => {
    expect(formatLapTime(0)).toBe('Outlap');
    expect(formatLapTime(-1)).toBe('Outlap');
    expect(formatLapTime(58.45)).toBe('58.45s');
    expect(formatLapTime(137.20)).toBe('2:17.20');
  });

  it('renders modal with sessions table when isOpen is true', () => {
    render(<SessionSelectModal isOpen={true} onClose={vi.fn()} />);

    expect(screen.getByText(/Select Track & Session/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Spa-Francorchamps/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Monza/i).length).toBeGreaterThan(0);
  });

  it('does not render when isOpen is false', () => {
    const { container } = render(<SessionSelectModal isOpen={false} onClose={vi.fn()} />);

    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(/Select Track & Session/i)).not.toBeInTheDocument();
  });

  it('renders empty state when there are no recorded sessions', () => {
    queries.useHistoryQuery.mockReturnValue({ data: undefined, isLoading: false });
    render(<SessionSelectModal isOpen={true} onClose={vi.fn()} />);

    expect(screen.getByText('0 Sessions')).toBeInTheDocument();
    expect(screen.getByText('No matching sessions found. Try adjusting your search or filters.')).toBeInTheDocument();
    expect(screen.getByText('No matching sessions found.')).toBeInTheDocument();
    expect(screen.getByText('Select a session from the table to view its laps.')).toBeInTheDocument();
    expect(getMobileCards()).toHaveLength(0);
  });

  it('filters sessions by search input', () => {
    render(<SessionSelectModal isOpen={true} onClose={vi.fn()} />);

    const searchInput = screen.getByPlaceholderText(/Search track, driver, car.../i);
    fireEvent.change(searchInput, { target: { value: 'Monza' } });

    expect(screen.getAllByText(/Monza/i).length).toBeGreaterThan(0);
    // Table should not contain Spa-Francorchamps title
    expect(screen.queryByTitle('Spa-Francorchamps')).not.toBeInTheDocument();
  });

  it('filters sessions by driver and car text in the search input', () => {
    render(<SessionSelectModal isOpen={true} onClose={vi.fn()} />);
    const searchInput = screen.getByPlaceholderText(/Search track, driver, car.../i);

    fireEvent.change(searchInput, { target: { value: 'hamilton' } });
    expect(getDesktopSessionTracks()).toEqual(['Silverstone']);

    fireEvent.change(searchInput, { target: { value: 'porsche' } });
    expect(getDesktopSessionTracks()).toEqual(['Spa-Francorchamps']);

    fireEvent.change(searchInput, { target: { value: 'no such session' } });
    expect(screen.getByText('No matching sessions found. Try adjusting your search or filters.')).toBeInTheDocument();
    expect(screen.getByText('0 Sessions')).toBeInTheDocument();
    expect(getMobileCards()).toHaveLength(0);
  });

  it('narrows results by track filter', () => {
    render(<SessionSelectModal isOpen={true} onClose={vi.fn()} />);
    expect(getDesktopSessionTracks()).toEqual(['Monza', 'Spa-Francorchamps', 'Silverstone']);

    fireEvent.click(screen.getByRole('button', { name: 'All Tracks (3)' }));
    const menu = document.body.lastElementChild;
    expect(within(menu).getByText('All Tracks (3)')).toBeInTheDocument();
    expect(within(menu).getByText('Monza')).toBeInTheDocument();
    expect(within(menu).getByText('Silverstone')).toBeInTheDocument();
    fireEvent.click(within(menu).getByText('Spa-Francorchamps'));

    expect(getDesktopSessionTracks()).toEqual(['Spa-Francorchamps']);
    expect(screen.getByRole('button', { name: 'Spa-Francorchamps' })).toBeInTheDocument();
    expect(screen.queryByTitle('Monza')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Silverstone')).not.toBeInTheDocument();
    expect(screen.getByText('1 Sessions')).toBeInTheDocument();
    // active session and lap panel follow the filtered list
    const lapsPanel = getLapsPanel();
    expect(within(lapsPanel).getByText('(Spa-Francorchamps)')).toBeInTheDocument();
    expect(within(lapsPanel).getByText('2 Laps')).toBeInTheDocument();
  });

  it('narrows results by driver filter', () => {
    render(<SessionSelectModal isOpen={true} onClose={vi.fn()} />);

    selectDropdownOption('All Drivers (2)', 'Lewis Hamilton');

    expect(getDesktopSessionTracks()).toEqual(['Silverstone']);
    expect(screen.queryByTitle('Monza')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Spa-Francorchamps')).not.toBeInTheDocument();
    expect(screen.getByText('1 Sessions')).toBeInTheDocument();
    // mobile card list is filtered too
    const mobileCards = getMobileCards();
    expect(mobileCards).toHaveLength(1);
    expect(within(mobileCards[0]).getByText('Silverstone')).toBeInTheDocument();
    expect(within(mobileCards[0]).getByText(/Lewis Hamilton · Ferrari 296 GT3/)).toBeInTheDocument();
  });

  it('narrows results by car filter', () => {
    render(<SessionSelectModal isOpen={true} onClose={vi.fn()} />);

    selectDropdownOption('All Cars (2)', 'Porsche 911 GT3 R');

    expect(getDesktopSessionTracks()).toEqual(['Spa-Francorchamps']);
    expect(screen.queryByTitle('Monza')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Silverstone')).not.toBeInTheDocument();
    expect(screen.getByText('1 Sessions')).toBeInTheDocument();
  });

  it('changes session order when the sort option changes', () => {
    render(<SessionSelectModal isOpen={true} onClose={vi.fn()} />);
    expect(getDesktopSessionTracks()).toEqual(['Monza', 'Spa-Francorchamps', 'Silverstone']);

    selectDropdownOption('Sort: Newest First', 'Sort: Oldest First');
    expect(getDesktopSessionTracks()).toEqual(['Silverstone', 'Spa-Francorchamps', 'Monza']);
    expect(within(getMobileCards()[0]).getByText('Silverstone')).toBeInTheDocument();

    selectDropdownOption('Sort: Oldest First', 'Sort: Fastest Lap');
    expect(getDesktopSessionTracks()).toEqual(['Silverstone', 'Monza', 'Spa-Francorchamps']);

    selectDropdownOption('Sort: Fastest Lap', 'Sort: Track (A-Z)');
    expect(getDesktopSessionTracks()).toEqual(['Monza', 'Silverstone', 'Spa-Francorchamps']);
    // active session follows the first row of the sorted list
    expect(within(getLapsPanel()).getByText('(Monza)')).toBeInTheDocument();
    expect(within(getLapsPanel()).getByText('1 Laps')).toBeInTheDocument();
  });

  it('restores the full list and clears controls when Reset is clicked', () => {
    render(<SessionSelectModal isOpen={true} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Reset/i })).not.toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(/Search track, driver, car.../i);
    fireEvent.change(searchInput, { target: { value: 'ferrari' } });
    selectDropdownOption('All Tracks (3)', 'Monza');
    expect(getDesktopSessionTracks()).toEqual(['Monza']);
    expect(screen.getByText('1 Sessions')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Reset/i }));

    expect(searchInput).toHaveValue('');
    expect(getDesktopSessionTracks()).toEqual(['Monza', 'Spa-Francorchamps', 'Silverstone']);
    expect(screen.getByText('3 Sessions')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All Tracks (3)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All Drivers (2)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All Cars (2)' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reset/i })).not.toBeInTheDocument();

    // filters can be applied again after reset
    selectDropdownOption('All Tracks (3)', 'Silverstone');
    expect(getDesktopSessionTracks()).toEqual(['Silverstone']);
  });

  it('reveals outlap rows when Outlaps is toggled on', () => {
    render(<SessionSelectModal isOpen={true} onClose={vi.fn()} />);
    fireEvent.click(screen.getByTitle('Spa-Francorchamps').closest('tr'));

    const lapsPanel = getLapsPanel();
    expect(within(lapsPanel).getByText('(Spa-Francorchamps)')).toBeInTheDocument();
    expect(within(lapsPanel).getByText('2 Laps')).toBeInTheDocument();
    expect(getLapsPanelRowLabels(lapsPanel)).toEqual(['Lap 1', 'Lap 2']);
    expect(within(lapsPanel).queryByText('Outlap')).not.toBeInTheDocument();
    // best lap shows a 0.00s delta, the slower lap shows its gap
    expect(within(lapsPanel).getByText('0.00s')).toBeInTheDocument();
    expect(within(lapsPanel).getByText('+1.25s')).toBeInTheDocument();

    const outlapsCheckbox = screen.getByRole('checkbox', { name: 'Outlaps' });
    expect(outlapsCheckbox).not.toBeChecked();
    fireEvent.click(outlapsCheckbox);

    expect(outlapsCheckbox).toBeChecked();
    expect(within(lapsPanel).getByText('3 Laps')).toBeInTheDocument();
    expect(getLapsPanelRowLabels(lapsPanel)).toEqual(['Outlap', 'Lap 1', 'Lap 2']);
    // outlap label plus its formatted lap time
    expect(within(lapsPanel).getAllByText('Outlap')).toHaveLength(2);

    // toggling off hides the outlap row again
    fireEvent.click(outlapsCheckbox);
    expect(outlapsCheckbox).not.toBeChecked();
    expect(within(lapsPanel).getByText('2 Laps')).toBeInTheDocument();
    expect(getLapsPanelRowLabels(lapsPanel)).toEqual(['Lap 1', 'Lap 2']);
    expect(within(lapsPanel).queryByText('Outlap')).not.toBeInTheDocument();
  });

  it('starts with outlaps shown and the selected lap session active when preset in the store', () => {
    useAppStore.setState({
      showOutlaps: true,
      selectedLap: { id: 1006, lap_number: 1, lap_time: 90.5 },
    });
    render(<SessionSelectModal isOpen={true} onClose={vi.fn()} />);

    expect(screen.getByRole('checkbox', { name: 'Outlaps' })).toBeChecked();
    const lapsPanel = getLapsPanel();
    expect(within(lapsPanel).getByText('(Silverstone)')).toBeInTheDocument();
    expect(within(lapsPanel).getByText('4 Laps')).toBeInTheDocument();
    expect(getLapsPanelRowLabels(lapsPanel)).toEqual(['Outlap', 'Lap 1', 'Lap 2', 'Lap 3']);
    // the row owning selectedLap is marked active in the sessions table and loaded in the laps panel
    const silverstoneRow = screen.getByTitle('Silverstone').closest('tr');
    expect(within(silverstoneRow).getByText('ACTIVE')).toBeInTheDocument();
    expect(within(lapsPanel).getByText('Loaded')).toBeInTheDocument();
  });

  it('selects the fastest lap when clicking Best button', () => {
    const onClose = vi.fn();
    render(<SessionSelectModal isOpen={true} onClose={onClose} />);

    // Default sort is 'newest': Monza (Sep 2) is first, Spa (Sep 1) is second
    const bestButtons = screen.getAllByRole('button', { name: /Best/i });
    expect(bestButtons.length).toBeGreaterThan(0);

    // Click Best on the first session (Monza, lap 1004)
    fireEvent.click(bestButtons[0]);

    const state = useAppStore.getState();
    expect(state.selectedLap).not.toBeNull();
    expect(state.selectedLap.id).toBe(1004); // Monza lap
    expect(state.selectedLap.track_name).toBe('Monza');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('selects the best lap of another session when clicking its Best button', () => {
    const onClose = vi.fn();
    render(<SessionSelectModal isOpen={true} onClose={onClose} />);

    const spaRow = screen.getByTitle('Spa-Francorchamps').closest('tr');
    fireEvent.click(within(spaRow).getByRole('button', { name: /Best/i }));

    const { selectedLap } = useAppStore.getState();
    expect(selectedLap).toMatchObject({
      id: 1003,
      lap_number: 2,
      lap_time: 137.20,
      player_id: 1,
      track_name: 'Spa-Francorchamps',
      car_name: 'Porsche 911 GT3 R',
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    // selecting the lap makes its session the active one
    expect(within(getLapsPanel()).getByText('(Spa-Francorchamps)')).toBeInTheDocument();
  });

  it('selects a specific lap from the laps table', () => {
    const onClose = vi.fn();
    render(<SessionSelectModal isOpen={true} onClose={onClose} />);

    // Click on Lap 1 row or select button
    const lap1Elements = screen.getAllByText(/Lap 1/i);
    expect(lap1Elements.length).toBeGreaterThan(0);
    fireEvent.click(lap1Elements[0]);

    const state = useAppStore.getState();
    expect(state.selectedLap).not.toBeNull();
    expect(onClose).toHaveBeenCalled();
  });

  it('loads a lap via the Select button with session metadata and marks it active', () => {
    const onClose = vi.fn();
    render(<SessionSelectModal isOpen={true} onClose={onClose} />);

    fireEvent.click(screen.getByTitle('Silverstone').closest('tr'));
    const lapsPanel = getLapsPanel();
    expect(within(lapsPanel).getByTitle('Sector 1: 30.50s')).toHaveTextContent('30.5');

    const lap2Row = within(lapsPanel).getByText('Lap 2').closest('tr');
    fireEvent.click(within(lap2Row).getByRole('button', { name: /Select/i }));

    const { selectedLap } = useAppStore.getState();
    expect(selectedLap).toMatchObject({
      id: 1007,
      player_id: 2,
      track_name: 'Silverstone',
      car_name: 'Ferrari 296 GT3',
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(within(lapsPanel).getByText('Loaded')).toBeInTheDocument();
    expect(within(screen.getByTitle('Silverstone').closest('tr')).getByText('ACTIVE')).toBeInTheDocument();
  });

  it('drills down from sessions to laps and back in the mobile layout', () => {
    const onClose = vi.fn();
    render(<SessionSelectModal isOpen={true} onClose={onClose} />);

    const mobile = getMobileContainer();
    expect(within(mobile).getByText('Sessions (3)')).toBeInTheDocument();
    expect(getMobileCards()).toHaveLength(3);

    // Newest-first order: Monza, Spa-Francorchamps, Silverstone
    fireEvent.click(getMobileCards()[1]);

    expect(within(mobile).queryByText('Tap session to see laps')).not.toBeInTheDocument();
    expect(within(mobile).getByRole('button', { name: /Sessions/i })).toBeInTheDocument();
    expect(within(mobile).getByText('Spa-Francorchamps')).toBeInTheDocument();
    expect(within(mobile).getByText('2 Laps')).toBeInTheDocument();
    expect(within(mobile).getByText('Lap 1')).toBeInTheDocument();
    expect(within(mobile).getByText('Lap 2')).toBeInTheDocument();
    expect(within(mobile).queryByText('Outlap')).not.toBeInTheDocument();

    // Back returns to the session cards
    fireEvent.click(within(mobile).getByRole('button', { name: /Sessions/i }));
    expect(within(mobile).getByText('Tap session to see laps')).toBeInTheDocument();
    expect(getMobileCards()).toHaveLength(3);

    // Drill into Spa again and pick Lap 2 from the mobile list
    fireEvent.click(getMobileCards()[1]);
    fireEvent.click(within(mobile).getByText('Lap 2'));

    expect(useAppStore.getState().selectedLap).toMatchObject({
      id: 1003,
      player_id: 1,
      track_name: 'Spa-Francorchamps',
      car_name: 'Porsche 911 GT3 R',
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
