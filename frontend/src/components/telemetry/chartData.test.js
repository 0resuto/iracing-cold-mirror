import { describe, it, expect } from 'vitest';
import {
  CHART_TOGGLES,
  INTERPOLATED_POINTS,
  SUB_CHARTS_CONFIG,
  UNIFIED_CHART_HEIGHT,
  buildAvailableLaps,
  buildReferenceOptions,
  computeGradientOffset,
  computeSectorBoundaries,
  findBestLapId,
  formatDistanceText,
  formatTimeDelta,
  getLastVisibleChartId,
  hasReferenceData,
  mergeLapWithReference,
  processLap,
  resolveTimeDelta,
  zoomMergedData,
} from './chartData';

const makePoint = (overrides = {}) => ({
  lap_dist_pct: 0,
  session_time: 0,
  speed: 100,
  rpm: 5000,
  gear: 2,
  throttle: 1,
  brake: 0,
  steering_angle: 0,
  wheel_angle: 0,
  slip_angle: 0,
  tc_active: 0,
  abs_active: 0,
  wheel_lock: 0,
  ...overrides,
});

const normalLap = [
  makePoint({ lap_dist_pct: 0, session_time: 0, speed: 100 }),
  makePoint({
    lap_dist_pct: 0.5,
    session_time: 45,
    speed: 200,
    rpm: 7000,
    gear: 4,
    steering_angle: 0.1,
    wheel_angle: 0.2,
    slip_angle: 0.05,
    tc_active: 1,
  }),
  makePoint({
    lap_dist_pct: 1,
    session_time: 90,
    speed: 150,
    rpm: 6000,
    gear: 3,
    throttle: 0,
    brake: 1,
    steering_angle: -0.1,
    wheel_angle: -0.2,
    slip_angle: -0.05,
    abs_active: 1,
  }),
];

describe('processLap', () => {
  it('interpolates a normal lap to a fixed number of points and normalizes time', () => {
    const result = processLap(normalLap);

    expect(result.data).toHaveLength(INTERPOLATED_POINTS);
    expect(result.lapTime).toBeCloseTo(90, 6);
    expect(result.localSpeed).toBeCloseTo(1 / 90, 8);

    const first = result.data[0];
    const last = result.data[result.data.length - 1];
    expect(first.lap_dist_pct).toBe(0);
    expect(last.lap_dist_pct).toBe(1);
    expect(first.session_time).toBeCloseTo(0, 6);
    expect(last.session_time).toBeCloseTo(90, 6);
    expect(first.speed).toBeCloseTo(100, 6);
    expect(last.speed).toBeCloseTo(150, 6);
    expect(first.elapsed_time).toBeCloseTo(first.session_time, 6);
    expect(last.elapsed_time).toBeCloseTo(90, 6);
    expect(first.rpm).toBe(5000);
    expect(last.rpm).toBe(6000);
    expect(first.wheel_angle).toBeCloseTo(0, 6);
    expect(last.wheel_angle).toBeCloseTo(-0.2, 6);
  });

  it('interpolates linearly in the middle of the lap', () => {
    const { data } = processLap(normalLap);

    const nearMid = data[750];
    expect(nearMid.lap_dist_pct).toBeCloseTo(750 / (INTERPOLATED_POINTS - 1), 8);
    expect(nearMid.speed).toBeCloseTo(200, 1);
    expect(nearMid.throttle).toBeCloseTo(1, 2);

    const nearQuarter = data[374];
    expect(nearQuarter.speed).toBeCloseTo(150, 0);
    expect(nearQuarter.gear).toBe(2);
    expect(nearQuarter.rpm).toBeCloseTo(5000 + 4000 * 374 / 1499, 6);
  });

  it('handles laps that cross the start line mid-recording', () => {
    const wrapLap = [
      makePoint({ lap_dist_pct: 0.95, session_time: 0, speed: 100 }),
      makePoint({ lap_dist_pct: 0.05, session_time: 5, speed: 120 }),
      makePoint({ lap_dist_pct: 0.45, session_time: 45, speed: 180 }),
      makePoint({ lap_dist_pct: 0.85, session_time: 80, speed: 140 }),
    ];

    const result = processLap(wrapLap);

    expect(result.data).toHaveLength(INTERPOLATED_POINTS);
    expect(result.lapTime).toBeCloseTo(80 / 0.9, 6);
    expect(result.data[0].session_time).toBeCloseTo(2.5, 6);
    expect(result.data[result.data.length - 1].session_time).toBeCloseTo(80, 6);
  });

  it('falls back to g-force and lat/lon values when dedicated fields are missing', () => {
    const lap = [
      makePoint({ lap_dist_pct: 0, session_time: 0, g_lat: 1.5, g_lon: -0.5, lat: 10, lon: 20 }),
      makePoint({ lap_dist_pct: 0.5, session_time: 5, g_lat: 0.5, g_lon: 0.25, lat: 11, lon: 22 }),
      makePoint({ lap_dist_pct: 1, session_time: 10, g_lat: -1.5, g_lon: 0.5, lat: 12, lon: 24 }),
    ];
    const { data } = processLap(lap);

    expect(data[0].lat_accel).toBeCloseTo(1.5, 6);
    expect(data[0].long_accel).toBeCloseTo(-0.5, 6);
    expect(data[0].lat).toBeCloseTo(10, 6);
    expect(data[0].lon).toBeCloseTo(20, 6);
    expect(data[data.length - 1].lat_accel).toBeCloseTo(0.5, 6);
    expect(data[data.length - 1].long_accel).toBeCloseTo(0.25, 6);
    expect(data[data.length - 1].lat).toBeCloseTo(12, 6);
    expect(data[data.length - 1].lon).toBeCloseTo(24, 6);
  });

  it('returns an empty result for empty or missing input', () => {
    expect(processLap(null)).toEqual({ data: [], lapTime: 0 });
    expect(processLap(undefined)).toEqual({ data: [], lapTime: 0 });
    expect(processLap([])).toEqual({ data: [], lapTime: 0 });
  });
});

const selectedLap = { id: 102, track_name: 'Spa', car_name: 'GT3' };

const playersFixture = [
  {
    id: 1,
    name: 'Alice',
    sessions: [
      {
        id: 11,
        track_name: 'Spa',
        car_name: 'GT3',
        laps: [
          { id: 1, lap_number: 0, lap_time: 0 },
          { id: 2, lap_number: 1, lap_time: 0 },
          { id: 3, lap_number: 2, lap_time: 125.5 },
        ],
      },
      {
        id: 12,
        track_name: 'Spa',
        car_name: 'F4',
        laps: [{ id: 4, lap_number: 1, lap_time: 100 }],
      },
      {
        id: 13,
        track_name: 'Monza',
        car_name: 'GT3',
        laps: [{ id: 5, lap_number: 1, lap_time: 90 }],
      },
    ],
  },
  {
    id: 2,
    name: 'Bob',
    sessions: [
      {
        id: 21,
        track_name: 'Spa',
        car_name: 'GT3',
        laps: [{ id: 6, lap_number: 1, lap_time: 123.25 }],
      },
    ],
  },
  {
    id: 3,
    name: 'NoSessions',
  },
  {
    id: 4,
    name: 'EmptySession',
    sessions: [{ id: 41, track_name: 'Spa', car_name: 'GT3' }],
  },
];

describe('buildAvailableLaps', () => {
  it('collects valid laps for matching track and car, sorted by lap time', () => {
    const laps = buildAvailableLaps(selectedLap, playersFixture);

    expect(laps.map(l => l.id)).toEqual([6, 3]);
    expect(laps[0].sessionName).toBe('Bob (Session 21)');
    expect(laps[1].sessionName).toBe('Alice (Session 11)');
    expect(laps[1].lap_number).toBe(2);
    expect(laps[1].lap_time).toBe(125.5);
  });

  it('uses the session start time in the session label when available', () => {
    const players = [
      {
        id: 1,
        name: 'Alice',
        sessions: [
          {
            id: 11,
            track_name: 'Spa',
            car_name: 'GT3',
            start_time: '2026-09-01T12:00:00Z',
            laps: [{ id: 3, lap_number: 2, lap_time: 125.5 }],
          },
        ],
      },
    ];

    const laps = buildAvailableLaps(selectedLap, players);
    expect(laps).toHaveLength(1);
    expect(laps[0].sessionName).toMatch(/^Alice \(.+\)$/);
    expect(laps[0].sessionName).not.toBe('Alice (Session 11)');
  });

  it('treats missing car names as an empty string when matching', () => {
    const players = [
      {
        id: 1,
        name: 'Alice',
        sessions: [
          { id: 11, track_name: 'Spa', laps: [{ id: 3, lap_number: 1, lap_time: 120 }] },
          { id: 12, track_name: 'Spa', car_name: 'GT3', laps: [{ id: 4, lap_number: 1, lap_time: 110 }] },
        ],
      },
    ];

    const withNoCar = buildAvailableLaps({ id: 1, track_name: 'Spa' }, players);
    expect(withNoCar.map(l => l.id)).toEqual([3]);

    const withCar = buildAvailableLaps(selectedLap, players);
    expect(withCar.map(l => l.id)).toEqual([4]);
  });

  it('returns an empty array for missing inputs', () => {
    expect(buildAvailableLaps(null, playersFixture)).toEqual([]);
    expect(buildAvailableLaps(selectedLap, null)).toEqual([]);
    expect(buildAvailableLaps(selectedLap, [])).toEqual([]);
    expect(buildAvailableLaps(selectedLap, [{ id: 1, name: 'X', sessions: [] }])).toEqual([]);
  });
});

describe('findBestLapId / buildReferenceOptions', () => {
  const availableLaps = [
    { id: 3, lap_number: 2, lap_time: 125.5, sessionName: 'Alice (Session 11)' },
    { id: 6, lap_number: 1, lap_time: 123.25, sessionName: 'Bob (Session 21)' },
    { id: 7, lap_number: 1, lap_time: 126.0, sessionName: 'Alice (Session 12)' },
    { id: 8, lap_number: 1, lap_time: 124.0, sessionName: 'Bob (Session 21)' },
    { id: 9, lap_number: 1, lap_time: 130.0 },
  ];

  it('finds the fastest valid lap', () => {
    expect(findBestLapId(availableLaps)).toBe(6);
    expect(findBestLapId([
      { id: 1, lap_number: 0, lap_time: 10 },
      { id: 2, lap_number: 1, lap_time: 0 },
    ])).toBeNull();
    expect(findBestLapId([])).toBeNull();
  });

  it('groups reference options by session and stars the best lap', () => {
    const options = buildReferenceOptions(availableLaps);

    expect(options).toEqual([
      {
        group: 'Alice (Session 11)',
        items: [{ value: 3, label: 'Lap 2 (125.50s)' }],
      },
      {
        group: 'Bob (Session 21)',
        items: [
          { value: 6, label: '★ Lap 1 (123.25s)' },
          { value: 8, label: 'Lap 1 (124.00s)' },
        ],
      },
      {
        group: 'Alice (Session 12)',
        items: [{ value: 7, label: 'Lap 1 (126.00s)' }],
      },
      {
        group: 'Laps',
        items: [{ value: 9, label: 'Lap 1 (130.00s)' }],
      },
    ]);
  });

  it('returns no options when there are no laps', () => {
    expect(buildReferenceOptions([])).toEqual([]);
  });
});

describe('computeSectorBoundaries', () => {
  it('returns cumulative sector fractions sorted by sector number', () => {
    const lap = {
      sectors: [
        { sector_number: 2, sector_time: 30 },
        { sector_number: 1, sector_time: 40 },
        { sector_number: 3, sector_time: 20 },
      ],
    };

    const boundaries = computeSectorBoundaries(lap, 90);
    expect(boundaries).toHaveLength(2);
    expect(boundaries[0]).toBeCloseTo(40 / 90, 8);
    expect(boundaries[1]).toBeCloseTo(70 / 90, 8);
  });

  it('returns an empty array for missing sectors, missing lap or zero lap time', () => {
    expect(computeSectorBoundaries(null, 90)).toEqual([]);
    expect(computeSectorBoundaries({}, 90)).toEqual([]);
    expect(computeSectorBoundaries({ sectors: [] }, 90)).toEqual([]);
    expect(computeSectorBoundaries({ sectors: [{ sector_number: 1, sector_time: 30 }] }, 90)).toEqual([]);
    expect(computeSectorBoundaries({ sectors: [{ sector_number: 1, sector_time: 40 }, { sector_number: 2, sector_time: 50 }] }, 0)).toEqual([]);
  });
});

describe('mergeLapWithReference', () => {
  const lap = [
    { lap_dist_pct: 0, elapsed_time: 0, speed: 100, throttle: 1, brake: 0, wheel_angle: 0, slip_angle: 0 },
    { lap_dist_pct: 0.5, elapsed_time: 45, speed: 200, throttle: 1, brake: 0, wheel_angle: Math.PI / 4, slip_angle: 0.1 },
    { lap_dist_pct: 1, elapsed_time: 90, speed: 150, throttle: 0, brake: 1, wheel_angle: null, slip_angle: null },
  ];

  const reference = [
    { lap_dist_pct: 0, elapsed_time: 0.5, speed: 110, throttle: 0.9, brake: 0.1, wheel_angle: 0, slip_angle: 0.01 },
    { lap_dist_pct: 0.4, elapsed_time: 41, speed: 120, throttle: 0.8, brake: 0.2, wheel_angle: Math.PI / 2, slip_angle: 0.02 },
    { lap_dist_pct: 0.8, elapsed_time: 82, speed: 150, throttle: 0.7, brake: 0.3, wheel_angle: -Math.PI / 2, slip_angle: 0.03 },
    { lap_dist_pct: 1, elapsed_time: 100, speed: 160, throttle: 0.6, brake: 0.4, wheel_angle: Math.PI, slip_angle: 0.04 },
  ];

  it('merges the nearest reference point and computes delta from elapsed times', () => {
    const merged = mergeLapWithReference(lap, reference, []);

    expect(merged).toHaveLength(3);

    expect(merged[0]).toMatchObject({
      speed: 100,
      ref_speed: 110,
      ref_throttle: 0.9,
      ref_brake: 0.1,
      ref_elapsed_time: 0.5,
      delta: 0.5,
      wheel_angle_deg: 0,
      ref_slip_angle: 0.01,
    });
    expect(merged[0].ref_wheel_angle_deg).toBeCloseTo(0, 8);

    expect(merged[1]).toMatchObject({
      speed: 200,
      ref_speed: 120,
      ref_elapsed_time: 41,
      delta: -4,
      ref_slip_angle: 0.02,
    });
    expect(merged[1].wheel_angle_deg).toBeCloseTo(45, 8);
    expect(merged[1].ref_wheel_angle_deg).toBeCloseTo(90, 8);

    expect(merged[2]).toMatchObject({
      ref_speed: 160,
      ref_elapsed_time: 100,
      delta: 10,
      wheel_angle_deg: null,
      ref_wheel_angle_deg: 180,
      ref_slip_angle: 0.04,
    });
  });

  it('prefers negated deltaData values when present', () => {
    const deltaData = [
      { lap_dist_pct: 0, delta: 0.2 },
      { lap_dist_pct: 0.5, delta: -0.3 },
      { lap_dist_pct: 1, delta: null },
    ];

    const merged = mergeLapWithReference(lap, reference, deltaData);
    expect(merged.map(p => p.delta)).toEqual([-0.2, 0.3, null]);
    expect(merged[0].ref_speed).toBe(110);
  });

  it('leaves reference fields null when no reference data is available', () => {
    const merged = mergeLapWithReference(lap, [], []);

    expect(merged).toHaveLength(3);
    merged.forEach(point => {
      expect(point.ref_speed).toBeNull();
      expect(point.ref_throttle).toBeNull();
      expect(point.ref_brake).toBeNull();
      expect(point.ref_wheel_angle_deg).toBeNull();
      expect(point.ref_slip_angle).toBeNull();
      expect(point.ref_elapsed_time).toBeNull();
      expect(point.delta).toBeNull();
    });
    expect(merged[1].wheel_angle_deg).toBeCloseTo(45, 8);
  });

  it('returns an empty array for missing or empty lap data', () => {
    expect(mergeLapWithReference([], reference, [])).toEqual([]);
    expect(mergeLapWithReference(null, reference, [])).toEqual([]);
    expect(mergeLapWithReference(undefined, reference, undefined)).toEqual([]);
  });
});

describe('computeGradientOffset', () => {
  it('returns 0.5 for empty or delta-less data', () => {
    expect(computeGradientOffset(null)).toBe(0.5);
    expect(computeGradientOffset([])).toBe(0.5);
    expect(computeGradientOffset([{ delta: null }, { delta: NaN }])).toBe(0.5);
  });

  it('returns 1 when all deltas are positive and 0 when all are negative', () => {
    expect(computeGradientOffset([{ delta: 0.5 }, { delta: 1.2 }])).toBe(1);
    expect(computeGradientOffset([{ delta: -0.5 }, { delta: -1.2 }])).toBe(0);
    expect(computeGradientOffset([{ delta: 0 }, { delta: 0 }])).toBe(0);
  });

  it('splits proportionally for mixed deltas', () => {
    expect(computeGradientOffset([{ delta: 1 }, { delta: -1 }])).toBeCloseTo(0.5, 8);
    expect(computeGradientOffset([{ delta: 2 }, { delta: -1 }])).toBeCloseTo(2 / 3, 8);
    expect(computeGradientOffset([{ delta: null }, { delta: 1 }, { delta: -3 }, { delta: NaN }])).toBeCloseTo(0.25, 8);
  });
});

describe('zoomMergedData', () => {
  const data = [{ id: 0 }, { id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];

  it('returns the same data when no brush range is set', () => {
    expect(zoomMergedData(data, null)).toBe(data);
  });

  it('slices inclusively for a brush range', () => {
    expect(zoomMergedData(data, [1, 3])).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
    expect(zoomMergedData(data, [0, 0])).toEqual([{ id: 0 }]);
  });

  it('returns an empty array for empty data', () => {
    expect(zoomMergedData([], [0, 1])).toEqual([]);
    expect(zoomMergedData(null, [0, 1])).toEqual([]);
  });
});

describe('chart configuration helpers', () => {
  it('exposes stable chart config constants', () => {
    expect(UNIFIED_CHART_HEIGHT).toBe(110);
    expect(INTERPOLATED_POINTS).toBe(1500);
    expect(SUB_CHARTS_CONFIG.map(c => c.id)).toEqual(['speed', 'throttle', 'brake', 'steering', 'slip']);
    expect(CHART_TOGGLES.map(c => c.id)).toEqual(['speed', 'throttle', 'brake', 'steering', 'slip', 'delta']);
    expect(CHART_TOGGLES.find(c => c.id === 'delta').label).toBe('Δ');
  });

  it('computes speed and throttle domains formatters', () => {
    const speedConfig = SUB_CHARTS_CONFIG.find(c => c.id === 'speed');
    expect(speedConfig.domain[1](0)).toBe(210);
    expect(speedConfig.domain[1](300)).toBe(320);

    const throttleConfig = SUB_CHARTS_CONFIG.find(c => c.id === 'throttle');
    expect(throttleConfig.tickFormatter(0.5)).toBe('50');
  });

  it('returns the id of the last visible sub chart', () => {
    const allVisible = Object.fromEntries(CHART_TOGGLES.map(c => [c.id, true]));
    expect(getLastVisibleChartId(SUB_CHARTS_CONFIG, allVisible)).toBe('slip');
    expect(getLastVisibleChartId(SUB_CHARTS_CONFIG, { ...allVisible, slip: false })).toBe('steering');
    expect(getLastVisibleChartId(SUB_CHARTS_CONFIG, { ...allVisible, steering: false, slip: false })).toBe('brake');
    expect(getLastVisibleChartId(SUB_CHARTS_CONFIG, {})).toBeNull();
  });
});

describe('tooltip helpers', () => {
  it('detects reference elapsed time presence', () => {
    expect(hasReferenceData({ ref_elapsed_time: null })).toBe(false);
    expect(hasReferenceData({ ref_elapsed_time: undefined })).toBe(false);
    expect(hasReferenceData({ ref_elapsed_time: 0 })).toBe(true);
    expect(hasReferenceData({ ref_elapsed_time: 12.5 })).toBe(true);
  });

  it('resolves time delta from delta, reference elapsed time or null', () => {
    expect(resolveTimeDelta({ delta: 0.5, elapsed_time: 10, ref_elapsed_time: 12 })).toBe(0.5);
    expect(resolveTimeDelta({ delta: 0, elapsed_time: 10, ref_elapsed_time: 12 })).toBe(0);
    expect(resolveTimeDelta({ delta: null, elapsed_time: 10, ref_elapsed_time: 12 })).toBe(2);
    expect(resolveTimeDelta({ delta: undefined, elapsed_time: 10, ref_elapsed_time: 0 })).toBe(-10);
    expect(resolveTimeDelta({ delta: null, elapsed_time: 10, ref_elapsed_time: null })).toBeNull();
    expect(resolveTimeDelta({ elapsed_time: 10 })).toBeNull();
  });

  it('formats time deltas with sign and two decimals', () => {
    expect(formatTimeDelta(1.234)).toBe('Δ +1.23s');
    expect(formatTimeDelta(-0.5)).toBe('Δ -0.50s');
    expect(formatTimeDelta(0)).toBe('Δ 0.00s');
  });

  it('formats distance text with and without track length', () => {
    expect(formatDistanceText({ lap_dist_pct: 0.25 }, 2000)).toBe('500m (25.0%)');
    expect(formatDistanceText({ lap_dist_pct: 0.256 }, 2000)).toBe('512m (25.6%)');
    expect(formatDistanceText({ lap_dist_pct: 0.5 }, null)).toBe('Dist: 50.0%');
    expect(formatDistanceText({ lap_dist_pct: 0.5 }, 0)).toBe('Dist: 50.0%');
  });
});
