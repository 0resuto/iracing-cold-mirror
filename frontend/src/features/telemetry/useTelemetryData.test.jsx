import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import { useTelemetryData } from './useTelemetryData';
import { useAppStore } from '../../store/useAppStore';
import * as queries from '../../api/queries';

vi.mock('../../api/queries', () => ({
  useHistoryQuery: vi.fn(),
  useLapTelemetryQuery: vi.fn(() => ({ data: [] })),
  useLapDeltaQuery: vi.fn(() => ({ data: [] })),
}));

vi.mock('react-router-dom', () => ({
  useLocation: vi.fn(() => ({ pathname: '/history' })),
}));

function makePlayers() {
  return [
    {
      id: 1,
      name: 'Player 1',
      sessions: [
        {
          id: 10,
          track_name: 'Spa',
          car_name: 'GT3',
          track_length: 7004,
          laps: [
            { id: 100, lap_number: 0, lap_time: 0.0 }, // outlap
            { id: 101, lap_number: 1, lap_time: 125.5 },
            { id: 102, lap_number: 2, lap_time: 124.0 },
          ],
        },
        {
          id: 11,
          track_name: 'Spa',
          car_name: 'Formula4', // different car
          laps: [
            { id: 103, lap_number: 1, lap_time: 110.0 },
          ],
        },
      ],
    },
    {
      id: 2,
      name: 'Player 2',
      sessions: [
        {
          id: 20,
          track_name: 'Spa',
          car_name: 'GT3', // same car, faster lap
          track_length: 7004,
          laps: [
            { id: 201, lap_number: 1, lap_time: 122.5 }, // all-time best GT3 at Spa
            { id: 202, lap_number: 2, lap_time: 123.0 },
          ],
        },
        {
          id: 21,
          track_name: 'Monza',
          car_name: 'GT3',
          laps: [
            { id: 210, lap_number: 1, lap_time: 100.0 },
          ],
        },
      ],
    },
  ];
}

describe('useTelemetryData', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
    vi.clearAllMocks();
    queries.useHistoryQuery.mockReturnValue({ data: [] });
    queries.useLapTelemetryQuery.mockReturnValue({ data: [] });
    queries.useLapDeltaQuery.mockReturnValue({ data: [] });
    useLocation.mockReturnValue({ pathname: '/history' });
  });

  it('calculates all-time best lap across all players for matching track and car', () => {
    const mockPlayers = [
      {
        id: 1,
        name: 'Player 1',
        sessions: [
          {
            id: 10,
            track_name: 'Spa',
            car_name: 'GT3',
            laps: [
              { id: 100, lap_number: 0, lap_time: 0.0 }, // outlap
              { id: 101, lap_number: 1, lap_time: 125.5 },
              { id: 102, lap_number: 2, lap_time: 124.0 },
            ],
          },
          {
            id: 11,
            track_name: 'Spa',
            car_name: 'Formula4', // different car
            laps: [
              { id: 103, lap_number: 1, lap_time: 110.0 },
            ],
          },
        ],
      },
      {
        id: 2,
        name: 'Player 2',
        sessions: [
          {
            id: 20,
            track_name: 'Spa',
            car_name: 'GT3', // same car, faster lap
            laps: [
              { id: 201, lap_number: 1, lap_time: 122.5 }, // all-time best GT3 at Spa
            ],
          },
        ],
      },
    ];

    queries.useHistoryQuery.mockReturnValue({ data: mockPlayers });

    // Select lap 101 (Player 1, Spa, GT3)
    useAppStore.getState().setSelectedLap({
      id: 101,
      lap_number: 1,
      lap_time: 125.5,
      player_id: 1,
      track_name: 'Spa',
      car_name: 'GT3',
    });

    const { result } = renderHook(() => useTelemetryData());

    // activeRefId should be 201 (Player 2's faster GT3 lap at Spa, not 103 Formula4)
    expect(result.current.activeRefId).toBe(201);
  });

  describe('currentSession', () => {
    it('resolves the session containing the selected lap and derives trackLength', () => {
      const mockPlayers = makePlayers();
      queries.useHistoryQuery.mockReturnValue({ data: mockPlayers });
      useAppStore.getState().setSelectedLap({
        id: 202,
        lap_number: 2,
        player_id: 2,
        track_name: 'Spa',
        car_name: 'GT3',
      });

      const { result } = renderHook(() => useTelemetryData());

      expect(result.current.currentSession).toBe(mockPlayers[1].sessions[0]);
      expect(result.current.currentSession.id).toBe(20);
      expect(result.current.trackLength).toBe(7004);
    });

    it('returns null currentSession and trackLength when the selected lap is not found', () => {
      queries.useHistoryQuery.mockReturnValue({ data: makePlayers() });
      useAppStore.getState().setSelectedLap({
        id: 999,
        lap_number: 1,
        track_name: 'Spa',
        car_name: 'GT3',
      });

      const { result } = renderHook(() => useTelemetryData());

      expect(result.current.currentSession).toBeNull();
      expect(result.current.trackLength).toBeNull();
    });

    it('returns null currentSession and best lap when players are empty', () => {
      queries.useHistoryQuery.mockReturnValue({ data: [] });
      useAppStore.getState().setSelectedLap({
        id: 101,
        lap_number: 1,
        track_name: 'Spa',
        car_name: 'GT3',
      });

      const { result } = renderHook(() => useTelemetryData());

      expect(result.current.currentSession).toBeNull();
      expect(result.current.trackLength).toBeNull();
      expect(result.current.activeRefId).toBeNull();
    });
  });

  describe('referenceLapId validation', () => {
    it('uses referenceLapId when it belongs to a matching track and car session (even another player)', () => {
      queries.useHistoryQuery.mockReturnValue({ data: makePlayers() });
      useAppStore.getState().setSelectedLap({
        id: 101,
        lap_number: 1,
        track_name: 'Spa',
        car_name: 'GT3',
      });
      useAppStore.getState().setReferenceLapId(202);

      const { result } = renderHook(() => useTelemetryData());

      expect(result.current.activeRefId).toBe(202);
    });

    it('accepts a reference lap that is an outlap as long as it is in a matching session', () => {
      queries.useHistoryQuery.mockReturnValue({ data: makePlayers() });
      useAppStore.getState().setSelectedLap({
        id: 101,
        lap_number: 1,
        track_name: 'Spa',
        car_name: 'GT3',
      });
      useAppStore.getState().setReferenceLapId(100);

      const { result } = renderHook(() => useTelemetryData());

      expect(result.current.activeRefId).toBe(100);
    });

    it('ignores referenceLapId from a different track and falls back to best lap', () => {
      queries.useHistoryQuery.mockReturnValue({ data: makePlayers() });
      useAppStore.getState().setSelectedLap({
        id: 101,
        lap_number: 1,
        track_name: 'Spa',
        car_name: 'GT3',
      });
      useAppStore.getState().setReferenceLapId(210); // Monza GT3 lap

      const { result } = renderHook(() => useTelemetryData());

      expect(result.current.activeRefId).toBe(201);
    });

    it('ignores referenceLapId from a different car and falls back to best lap', () => {
      queries.useHistoryQuery.mockReturnValue({ data: makePlayers() });
      useAppStore.getState().setSelectedLap({
        id: 101,
        lap_number: 1,
        track_name: 'Spa',
        car_name: 'GT3',
      });
      useAppStore.getState().setReferenceLapId(103); // Formula4 lap at Spa

      const { result } = renderHook(() => useTelemetryData());

      expect(result.current.activeRefId).toBe(201);
    });
  });

  describe('best lap selection', () => {
    it('ignores outlaps, non-positive lap times, other tracks/cars, and returns null when all laps are invalid', () => {
      const mockPlayers = [
        {
          id: 1,
          sessions: [
            {
              id: 1,
              track_name: 'Spa',
              car_name: 'GT3',
              laps: [
                { id: 11, lap_number: 0, lap_time: 1.0 }, // outlap (too fast to trust)
                { id: 12, lap_number: 1, lap_time: 0 }, // zero time
                { id: 13, lap_number: 2, lap_time: -5 }, // negative time
              ],
            },
            {
              id: 2,
              track_name: 'Spa',
              car_name: 'Formula4',
              laps: [{ id: 21, lap_number: 1, lap_time: 50.0 }], // different car
            },
            {
              id: 3,
              track_name: 'Monza',
              car_name: 'GT3',
              laps: [{ id: 31, lap_number: 1, lap_time: 50.0 }], // different track
            },
          ],
        },
        {
          id: 2,
          sessions: [
            {
              id: 4,
              track_name: 'Spa',
              // car_name missing -> defaults to ''
              laps: [{ id: 41, lap_number: 1, lap_time: 80.0 }],
            },
          ],
        },
      ];
      queries.useHistoryQuery.mockReturnValue({ data: mockPlayers });
      useAppStore.getState().setSelectedLap({
        id: 11,
        lap_number: 0,
        track_name: 'Spa',
        car_name: 'GT3',
      });

      const { result } = renderHook(() => useTelemetryData());

      expect(result.current.activeRefId).toBeNull();
    });

    it("matches sessions with a missing car_name against a selected lap with car_name ''", () => {
      const mockPlayers = [
        {
          id: 1,
          sessions: [
            {
              id: 1,
              track_name: 'Spa',
              laps: [{ id: 11, lap_number: 1, lap_time: 90.0 }],
            },
          ],
        },
        {
          id: 2,
          sessions: [
            {
              id: 2,
              track_name: 'Spa',
              car_name: 'GT3',
              laps: [{ id: 21, lap_number: 1, lap_time: 80.0 }], // different car
            },
          ],
        },
      ];
      queries.useHistoryQuery.mockReturnValue({ data: mockPlayers });
      useAppStore.getState().setSelectedLap({
        id: 11,
        lap_number: 1,
        track_name: 'Spa',
      });

      const { result } = renderHook(() => useTelemetryData());

      expect(result.current.activeRefId).toBe(11);
    });

    it('keeps the first encountered lap on equal lap times (players -> sessions -> laps order)', () => {
      const mockPlayers = [
        {
          id: 1,
          sessions: [
            { id: 1, track_name: 'Spa', car_name: 'GT3', laps: [{ id: 11, lap_number: 1, lap_time: 120.0 }] },
          ],
        },
        {
          id: 2,
          sessions: [
            { id: 2, track_name: 'Spa', car_name: 'GT3', laps: [{ id: 21, lap_number: 1, lap_time: 120.0 }] },
          ],
        },
      ];
      queries.useHistoryQuery.mockReturnValue({ data: mockPlayers });
      useAppStore.getState().setSelectedLap({
        id: 21,
        lap_number: 1,
        track_name: 'Spa',
        car_name: 'GT3',
      });

      const { result } = renderHook(() => useTelemetryData());

      expect(result.current.activeRefId).toBe(11);
    });
  });

  describe('live mode', () => {
    it('returns empty telemetry arrays and passes null ids while keeping isLive true', () => {
      useLocation.mockReturnValue({ pathname: '/live' });
      queries.useHistoryQuery.mockReturnValue({ data: makePlayers() });
      queries.useLapTelemetryQuery.mockReturnValue({ data: [{ speed: 100 }] });
      queries.useLapDeltaQuery.mockReturnValue({ data: [{ delta: 0.1 }] });

      useAppStore.getState().setSelectedLap({
        id: 101,
        lap_number: 1,
        track_name: 'Spa',
        car_name: 'GT3',
      });

      const { result } = renderHook(() => useTelemetryData());

      expect(result.current.isLive).toBe(true);
      expect(result.current.lapData).toEqual([]);
      expect(result.current.referenceData).toEqual([]);
      expect(result.current.deltaData).toEqual([]);
      expect(result.current.activeRefId).toBe(201);

      expect(queries.useLapTelemetryQuery).toHaveBeenNthCalledWith(1, 101, true);
      expect(queries.useLapTelemetryQuery).toHaveBeenNthCalledWith(2, null, true);
      expect(queries.useLapDeltaQuery).toHaveBeenCalledWith(null, 201);
    });
  });

  describe('query arguments', () => {
    it('passes selected lap id and active reference id to telemetry and delta queries', () => {
      queries.useHistoryQuery.mockReturnValue({ data: makePlayers() });
      queries.useLapTelemetryQuery.mockImplementation((lapId) => ({
        data: lapId === 101 ? [{ speed: 50 }] : lapId === 202 ? [{ speed: 55 }] : [],
      }));
      queries.useLapDeltaQuery.mockReturnValue({ data: [{ delta: 0.5 }] });

      useAppStore.getState().setSelectedLap({
        id: 101,
        lap_number: 1,
        track_name: 'Spa',
        car_name: 'GT3',
      });
      useAppStore.getState().setReferenceLapId(202);

      const { result } = renderHook(() => useTelemetryData());

      expect(queries.useLapTelemetryQuery).toHaveBeenNthCalledWith(1, 101, false);
      expect(queries.useLapTelemetryQuery).toHaveBeenNthCalledWith(2, 202, false);
      expect(queries.useLapDeltaQuery).toHaveBeenCalledWith(101, 202);
      expect(result.current.lapData).toEqual([{ speed: 50 }]);
      expect(result.current.referenceData).toEqual([{ speed: 55 }]);
      expect(result.current.deltaData).toEqual([{ delta: 0.5 }]);
    });
  });

  describe('larger dataset', () => {
    it('resolves activeRefId and currentSession correctly for 50 players x 8 sessions x 15 laps', () => {
      const lapId = (p, s, i) => p * 100000 + s * 1000 + i;
      const mockPlayers = Array.from({ length: 50 }, (_, p) => ({
        id: p + 1,
        sessions: Array.from({ length: 8 }, (_, s) => ({
          id: p * 100 + s,
          track_name: `Track${s % 4}`,
          car_name: `Car${p % 2}`,
          track_length: 5000 + (s % 4) * 1000,
          laps: Array.from({ length: 15 }, (_, i) => ({
            id: lapId(p, s, i),
            lap_number: i,
            // Unique minimum among Track1 + Car1 is p=49, s=5, i=14
            lap_time: 100 + (50 - p) + (8 - s) + (15 - i) * 0.01,
          })),
        })),
      }));
      queries.useHistoryQuery.mockReturnValue({ data: mockPlayers });

      useAppStore.getState().setSelectedLap({
        id: lapId(3, 1, 5),
        lap_number: 5,
        track_name: 'Track1',
        car_name: 'Car1',
      });

      const { result, unmount } = renderHook(() => useTelemetryData());

      expect(result.current.currentSession).toBe(mockPlayers[3].sessions[1]);
      expect(result.current.trackLength).toBe(6000);
      expect(result.current.activeRefId).toBe(lapId(49, 5, 14));
      unmount();

      // A valid reference lap from another player's matching session overrides the best lap
      useAppStore.getState().setReferenceLapId(lapId(7, 5, 2));
      const { result: refResult, unmount: unmountRef } = renderHook(() => useTelemetryData());
      expect(refResult.current.activeRefId).toBe(lapId(7, 5, 2));
      unmountRef();

      // A reference lap with the right track but wrong car is rejected
      useAppStore.getState().setReferenceLapId(lapId(6, 5, 2));
      const { result: invalidRefResult } = renderHook(() => useTelemetryData());
      expect(invalidRefResult.current.activeRefId).toBe(lapId(49, 5, 14));
    });
  });
});
