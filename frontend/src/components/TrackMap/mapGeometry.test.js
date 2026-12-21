import { describe, it, expect, vi } from 'vitest';
import {
  extractGpsPoints,
  resolvePrimaryCar,
  resolveReferenceCar,
  computeSectorBoundaries,
  computeTurnMarkers,
  computeUnderlayTransform,
  resolveSchematicCarState,
  resolveSchematicRefCarState,
  computeHoverProgress,
} from './mapGeometry';

const SVG_DATA = { id: 'scene' };

describe('extractGpsPoints', () => {
  it('returns null for empty or missing input', () => {
    expect(extractGpsPoints(null)).toBeNull();
    expect(extractGpsPoints(undefined)).toBeNull();
    expect(extractGpsPoints([])).toBeNull();
  });

  it('returns null when fewer than two valid points remain', () => {
    expect(extractGpsPoints([{ lat: 1, lon: 2, lap_dist_pct: 0.5 }])).toBeNull();
    expect(extractGpsPoints([
      { lat: null, lon: 2, lap_dist_pct: 0.2 },
      { lat: 1, lon: null, lap_dist_pct: 0.4 },
      { lat: 1, lon: 2, lap_dist_pct: '0.6' },
    ])).toBeNull();
  });

  it('filters invalid points, sorts by lap distance and keeps boundaries', () => {
    const input = [
      { id: 'b', lat: 2, lon: 2, lap_dist_pct: 0.8 },
      { id: 'a', lat: 1, lon: 1, lap_dist_pct: 0.2 },
      { id: 'start', lat: 0, lon: 0, lap_dist_pct: 0.004 },
      { id: 'end', lat: 0, lon: 0, lap_dist_pct: 0.996 },
      { id: 'no-lat', lat: null, lon: 3, lap_dist_pct: 0.5 },
      { id: 'no-lon', lat: 3, lon: null, lap_dist_pct: 0.5 },
      { id: 'string-pct', lat: 3, lon: 3, lap_dist_pct: '0.5' },
      { id: 'low-edge', lat: 4, lon: 4, lap_dist_pct: 0.005 },
      { id: 'high-edge', lat: 5, lon: 5, lap_dist_pct: 0.995 },
    ];
    const originalOrder = input.map(p => p.id);

    const points = extractGpsPoints(input);

    expect(points.map(p => p.id)).toEqual(['low-edge', 'a', 'b', 'high-edge']);
    expect(input.map(p => p.id)).toEqual(originalOrder);
  });
});

describe('resolvePrimaryCar', () => {
  const lapData = [
    { session_time: 0, lap_dist_pct: 0.1, lat: 1, lon: 1 },
    { session_time: 10, lap_dist_pct: 0.5, lat: 2, lon: 2 },
    { session_time: 20, lap_dist_pct: 0.9, lat: 3, lon: 3 },
  ];

  it('returns null without lap data or scene', () => {
    expect(resolvePrimaryCar(null, null, SVG_DATA)).toBeNull();
    expect(resolvePrimaryCar([], null, SVG_DATA)).toBeNull();
    expect(resolvePrimaryCar(lapData, null, null)).toBeNull();
  });

  it('uses the first lap point when nothing is hovered', () => {
    expect(resolvePrimaryCar(lapData, null, SVG_DATA)).toEqual({
      currentData: lapData[0],
      prevData: null,
    });
  });

  it('uses hovered GPS data and finds the previous point by session time', () => {
    const hovered = { session_time: 10, lap_dist_pct: 0.5, lat: 9, lon: 9 };
    expect(resolvePrimaryCar(lapData, hovered, SVG_DATA)).toEqual({
      currentData: hovered,
      prevData: lapData[0],
    });
  });

  it('finds the previous point by lap distance when session time does not match', () => {
    const hovered = { session_time: 999, lap_dist_pct: 0.9005, lat: 9, lon: 9 };
    expect(resolvePrimaryCar(lapData, hovered, SVG_DATA)).toEqual({
      currentData: hovered,
      prevData: lapData[1],
    });
  });

  it('leaves prevData null when hovered GPS data matches no lap point', () => {
    const hovered = { session_time: 999, lap_dist_pct: 0.333, lat: 9, lon: 9 };
    expect(resolvePrimaryCar(lapData, hovered, SVG_DATA)).toEqual({
      currentData: hovered,
      prevData: null,
    });
  });

  it('snaps hovered lap_dist_pct to the nearest lap point with GPS data', () => {
    const result = resolvePrimaryCar(lapData, { lap_dist_pct: 0.52 }, SVG_DATA);
    expect(result).toEqual({ currentData: lapData[1], prevData: lapData[0] });
  });

  it('skips points without GPS data when snapping and uses the raw previous index', () => {
    const withInvalid = [
      lapData[0],
      { session_time: 5, lap_dist_pct: 0.4, lat: null, lon: null },
      { session_time: 15, lap_dist_pct: 0.6, lat: 4, lon: 4 },
    ];
    const result = resolvePrimaryCar(withInvalid, { lap_dist_pct: 0.45 }, SVG_DATA);
    expect(result.currentData).toBe(withInvalid[2]);
    // prevData is the raw previous index in lapData, even if that point lacks GPS data
    expect(result.prevData).toBe(withInvalid[1]);
  });

  it('returns null points when snapping finds no point with GPS data', () => {
    const invalid = [{ session_time: 0, lap_dist_pct: 0.5, lat: null, lon: null }];
    expect(resolvePrimaryCar(invalid, { lap_dist_pct: 0.5 }, SVG_DATA)).toEqual({
      currentData: null,
      prevData: null,
    });
  });
});

describe('resolveReferenceCar', () => {
  const referenceData = [
    { session_time: 0, lap_dist_pct: 0.1, lat: 1, lon: 1 },
    { session_time: 10, lap_dist_pct: 0.5, lat: 2, lon: 2 },
    { session_time: 20, lap_dist_pct: 0.9, lat: 3, lon: 3 },
  ];

  it('returns null without reference data or scene', () => {
    expect(resolveReferenceCar(null, null, SVG_DATA)).toBeNull();
    expect(resolveReferenceCar([], null, SVG_DATA)).toBeNull();
    expect(resolveReferenceCar(referenceData, null, null)).toBeNull();
  });

  it('uses the first reference point when nothing is hovered', () => {
    expect(resolveReferenceCar(referenceData, null, SVG_DATA)).toEqual({
      currentData: referenceData[0],
      prevData: null,
    });
    expect(resolveReferenceCar(referenceData, { session_time: 5 }, SVG_DATA)).toEqual({
      currentData: referenceData[0],
      prevData: null,
    });
  });

  it('snaps to the nearest reference point by lap_dist_pct', () => {
    expect(resolveReferenceCar(referenceData, { lap_dist_pct: 0.48 }, SVG_DATA)).toEqual({
      currentData: referenceData[1],
      prevData: referenceData[0],
    });
    expect(resolveReferenceCar(referenceData, { lap_dist_pct: 0 }, SVG_DATA)).toEqual({
      currentData: referenceData[0],
      prevData: null,
    });
  });

  it('skips reference points without GPS data', () => {
    const withInvalid = [
      referenceData[0],
      { session_time: 10, lap_dist_pct: 0.5, lat: null, lon: null },
      referenceData[2],
    ];
    const result = resolveReferenceCar(withInvalid, { lap_dist_pct: 0.5 }, SVG_DATA);
    expect(result).toEqual({ currentData: withInvalid[0], prevData: null });
  });
});

describe('computeSectorBoundaries', () => {
  const svgData = {
    lonScale: 1,
    minX: 0,
    minY: 0,
    scale: 2,
    xOffset: 5,
    yOffset: 7,
    vbHeight: 100,
  };
  const lapData = [
    { session_time: 10, lat: 0, lon: 0 },
    { session_time: 20, lat: 20, lon: 10 },
    { session_time: 30, lat: 40, lon: 20 },
  ];
  const selectedLap = {
    sectors: [
      { sector_number: 2, sector_time: 15 },
      { sector_number: 1, sector_time: 10 },
      { sector_number: 3, sector_time: 5 },
    ],
  };

  it('returns an empty list for missing or degenerate input', () => {
    expect(computeSectorBoundaries(null, lapData, svgData)).toEqual([]);
    expect(computeSectorBoundaries({}, lapData, svgData)).toEqual([]);
    expect(computeSectorBoundaries({ sectors: [] }, lapData, svgData)).toEqual([]);
    expect(computeSectorBoundaries(selectedLap, [], svgData)).toEqual([]);
    expect(computeSectorBoundaries(selectedLap, lapData, null)).toEqual([]);
    expect(computeSectorBoundaries({ sectors: [{ sector_number: 1, sector_time: 30 }] }, lapData, svgData)).toEqual([]);
  });

  it('places boundaries at cumulative sector times projected to screen space', () => {
    const boundaries = computeSectorBoundaries(selectedLap, lapData, svgData);
    // Sector 1 ends at +10s (point index 1), sector 2 ends at +25s (closest: point index 2 at +20s)
    expect(boundaries).toEqual([
      { x: 25, y: 53, sector_number: 1 },
      { x: 45, y: 13, sector_number: 2 },
    ]);
  });

  it('ignores points without lat/lon and returns empty when none are valid', () => {
    const withNull = [
      { session_time: 10, lat: null, lon: 0 },
      { session_time: 20, lat: 20, lon: 10 },
    ];
    const sectors = { sectors: [{ sector_number: 1, sector_time: 10 }, { sector_number: 2, sector_time: 10 }] };
    expect(computeSectorBoundaries(sectors, withNull, svgData)).toEqual([
      { x: 25, y: 53, sector_number: 1 },
    ]);

    const allNull = [{ session_time: 10, lat: null, lon: null }];
    expect(computeSectorBoundaries(sectors, allNull, svgData)).toEqual([]);
  });
});

describe('computeTurnMarkers', () => {
  const projectToScreen = (lon, lat) => ({ x: lon * 2, y: lat + 5 });
  const svgData = { projectToScreen };
  const lapData = [
    { lap_dist_pct: 0.1, lat: 10, lon: 10 },
    { lap_dist_pct: 0.3, lat: 30, lon: 30 },
    { lap_dist_pct: 0.8, lat: 80, lon: 80 },
  ];

  it('returns an empty list for missing or degenerate input', () => {
    expect(computeTurnMarkers(null, lapData, svgData)).toEqual([]);
    expect(computeTurnMarkers({}, lapData, svgData)).toEqual([]);
    expect(computeTurnMarkers({ turns: [] }, lapData, svgData)).toEqual([]);
    expect(computeTurnMarkers({ turns: [{ apex_pct: 0.5 }] }, [], svgData)).toEqual([]);
    expect(computeTurnMarkers({ turns: [{ apex_pct: 0.5 }] }, lapData, null)).toEqual([]);
  });

  it('places each turn at the nearest lap point projected to screen space', () => {
    const trackDef = {
      turns: [
        { turn_number: 1, label: 'T1', apex_pct: 0.25 },
        { turn_number: 2, apex_pct: 0.75 },
      ],
    };
    expect(computeTurnMarkers(trackDef, lapData, svgData)).toEqual([
      { turn_number: 1, label: 'T1', apex_pct: 0.25, x: 60, y: 35 },
      { turn_number: 2, apex_pct: 0.75, x: 160, y: 85 },
    ]);
  });

  it('skips lap points without GPS data and drops turns with no candidate', () => {
    const trackDef = { turns: [{ turn_number: 1, apex_pct: 0.5 }] };
    const withInvalid = [
      { lap_dist_pct: 0.5, lat: null, lon: null },
      { lap_dist_pct: 0.2, lat: 10, lon: 20 },
    ];
    expect(computeTurnMarkers(trackDef, withInvalid, svgData)).toEqual([
      { turn_number: 1, apex_pct: 0.5, x: 40, y: 15 },
    ]);
    expect(computeTurnMarkers(trackDef, [withInvalid[0]], svgData)).toEqual([]);
  });
});

describe('computeUnderlayTransform', () => {
  const trackDef = { svg_path_outside: 'M -10 -10 L 110 -10 L 110 110 L -10 110 Z' };
  const svgData = { projectToScreen: (lon, lat) => ({ x: lon, y: lat }) };
  const makePoints = (count) => Array.from({ length: count }, (_, i) => ({
    lap_dist_pct: i / count,
    lon: (i / count) * 100,
    lat: 0,
  }));

  it('returns null for missing inputs or fewer than 10 lap points', () => {
    const sampler = { getCoordAtPct: vi.fn(() => ({ x: 0, y: 0 })) };
    expect(computeUnderlayTransform({ trackDef: {}, trackSampler: sampler, svgData, lapGpsPoints: makePoints(12) })).toBeNull();
    expect(computeUnderlayTransform({ trackDef, trackSampler: null, svgData, lapGpsPoints: makePoints(12) })).toBeNull();
    expect(computeUnderlayTransform({ trackDef, trackSampler: sampler, svgData: null, lapGpsPoints: makePoints(12) })).toBeNull();
    expect(computeUnderlayTransform({ trackDef, trackSampler: sampler, svgData, lapGpsPoints: null })).toBeNull();
    expect(computeUnderlayTransform({ trackDef, trackSampler: sampler, svgData, lapGpsPoints: makePoints(9) })).toBeNull();
  });

  it('samples 60 points around the lap and returns the similarity matrix', () => {
    const sampler = { getCoordAtPct: vi.fn((pct) => ({ x: pct * 100, y: 0 })) };
    const transform = computeUnderlayTransform({
      trackDef,
      trackSampler: sampler,
      svgData,
      lapGpsPoints: makePoints(60),
    });

    expect(sampler.getCoordAtPct).toHaveBeenCalledTimes(60);
    expect(sampler.getCoordAtPct).toHaveBeenNthCalledWith(1, 0);
    expect(sampler.getCoordAtPct).toHaveBeenNthCalledWith(60, 59 / 60);
    expect(transform).toBe('matrix(1.000000, 0.000000, 0.000000, 1.000000, 0.000, 0.000)');
  });

  it('honours a custom sample count and returns null for degenerate geometry', () => {
    const sampler = { getCoordAtPct: vi.fn((pct) => ({ x: pct * 100, y: 0 })) };
    const transform = computeUnderlayTransform({
      trackDef,
      trackSampler: sampler,
      svgData,
      lapGpsPoints: makePoints(12),
      sampleCount: 12,
    });
    expect(sampler.getCoordAtPct).toHaveBeenCalledTimes(12);
    expect(transform).toMatch(/^matrix\(/);

    const staticSampler = { getCoordAtPct: () => ({ x: 5, y: 5 }) };
    expect(computeUnderlayTransform({
      trackDef,
      trackSampler: staticSampler,
      svgData,
      lapGpsPoints: makePoints(12),
      sampleCount: 12,
    })).toBeNull();
  });
});

describe('resolveSchematicCarState', () => {
  const trackSampler = {
    getCoordAndHeading: vi.fn((pct) => ({ x: pct * 100, y: pct * 200, headingDeg: 45 })),
  };

  it('returns invalid state without a sampler', () => {
    expect(resolveSchematicCarState(null, null, [])).toEqual({ isValid: false });
  });

  it('uses hovered lap distance and speed when present', () => {
    const state = resolveSchematicCarState(trackSampler, { lap_dist_pct: 0.5, speed: 80 }, []);
    expect(trackSampler.getCoordAndHeading).toHaveBeenCalledWith(0.5);
    expect(state).toEqual({ isValid: true, x: 50, y: 100, headingAngle: 45, travelAngle: 45, speed: 80 });
  });

  it('parses string lap distances and preserves zero speed', () => {
    const state = resolveSchematicCarState(trackSampler, { lap_dist_pct: '0.25', speed: 0 }, [{ lap_dist_pct: 0.9, speed: 50 }]);
    expect(trackSampler.getCoordAndHeading).toHaveBeenCalledWith(0.25);
    expect(state.speed).toBe(0);
    expect(state.x).toBe(25);
  });

  it('falls back to the first lap point, then to lap start', () => {
    const fromLap = resolveSchematicCarState(trackSampler, null, [{ lap_dist_pct: 0.4, speed: 60 }]);
    expect(fromLap).toEqual({ isValid: true, x: 40, y: 80, headingAngle: 45, travelAngle: 45, speed: 60 });

    const hoveredSpeedOnly = resolveSchematicCarState(trackSampler, { speed: 90 }, [{ lap_dist_pct: 0.4, speed: 60 }]);
    expect(hoveredSpeedOnly.x).toBe(40);
    expect(hoveredSpeedOnly.speed).toBe(90);

    const empty = resolveSchematicCarState(trackSampler, null, []);
    expect(empty).toEqual({ isValid: true, x: 0, y: 0, headingAngle: 45, travelAngle: 45, speed: 0 });
  });
});

describe('resolveSchematicRefCarState', () => {
  const trackSampler = {
    getCoordAndHeading: vi.fn((pct) => ({ x: pct * 100, y: pct * 200, headingDeg: 30 })),
  };
  const referenceData = [
    { session_time: 1000, lap_dist_pct: 0.1, lat: 1, lon: 1 },
    { session_time: 1015, lap_dist_pct: 0.3, lat: 2, lon: 2 },
    { session_time: 1030, lap_dist_pct: 0.5, lat: 3, lon: 3 },
  ];

  it('returns invalid state without a sampler or reference data', () => {
    expect(resolveSchematicRefCarState(null, referenceData, null, [])).toEqual({ isValid: false });
    expect(resolveSchematicRefCarState(trackSampler, null, null, [])).toEqual({ isValid: false });
    expect(resolveSchematicRefCarState(trackSampler, [], null, [])).toEqual({ isValid: false });
  });

  it('uses the first reference point when nothing is hovered', () => {
    const state = resolveSchematicRefCarState(trackSampler, referenceData, null, []);
    expect(trackSampler.getCoordAndHeading).toHaveBeenCalledWith(0.1);
    expect(state).toEqual({ isValid: true, x: 10, y: 20, headingAngle: 30, travelAngle: 30, speed: 100 });
  });

  it('matches the hovered elapsed time against the reference lap elapsed time', () => {
    const lapData = [{ session_time: 100 }];
    const state = resolveSchematicRefCarState(trackSampler, referenceData, { session_time: 120 }, lapData);
    expect(trackSampler.getCoordAndHeading).toHaveBeenCalledWith(0.3);
    expect(state.x).toBe(30);
    expect(state.speed).toBe(100);
  });

  it('falls back to the first reference point when hovered time has no lap data', () => {
    const state = resolveSchematicRefCarState(trackSampler, referenceData, { session_time: 120 }, []);
    expect(trackSampler.getCoordAndHeading).toHaveBeenCalledWith(0.1);
    expect(state.x).toBe(10);
  });
});

describe('computeHoverProgress', () => {
  it('returns zero progress without hovered data', () => {
    expect(computeHoverProgress({ hoveredData: null, lapData: [{ session_time: 5 }], lapTime: 90 })).toEqual({
      progress: 0,
      displayTime: 0,
    });
  });

  it('uses lap_dist_pct for progress and lap-relative elapsed time', () => {
    const result = computeHoverProgress({
      hoveredData: { session_time: 45, lap_dist_pct: 0.5 },
      lapData: [{ session_time: 5 }],
      lapTime: 90,
    });
    expect(result).toEqual({ progress: 0.5, displayTime: 40 });
  });

  it('parses string lap distances and clamps negative elapsed time to zero', () => {
    const result = computeHoverProgress({
      hoveredData: { session_time: 2, lap_dist_pct: '0.25' },
      lapData: [{ session_time: 5 }],
      lapTime: 90,
    });
    expect(result).toEqual({ progress: 0.25, displayTime: 0 });
  });

  it('derives progress from time when lap_dist_pct is absent and caps at 100%', () => {
    const midLap = computeHoverProgress({
      hoveredData: { session_time: 50 },
      lapData: [{ session_time: 5 }],
      lapTime: 90,
    });
    expect(midLap.progress).toBeCloseTo(0.5, 5);
    expect(midLap.displayTime).toBe(45);

    const pastEnd = computeHoverProgress({
      hoveredData: { session_time: 500 },
      lapData: [{ session_time: 5 }],
      lapTime: 90,
    });
    expect(pastEnd.progress).toBe(1);
  });

  it('handles missing lap time, missing lap data and unparseable percentages', () => {
    expect(computeHoverProgress({
      hoveredData: { session_time: 50 },
      lapData: [{ session_time: 5 }],
      lapTime: 0,
    }).progress).toBe(0);

    expect(computeHoverProgress({
      hoveredData: { session_time: 30, lap_dist_pct: 'not-a-number' },
      lapData: null,
      lapTime: null,
    })).toEqual({ progress: 0, displayTime: 30 });
  });
});
