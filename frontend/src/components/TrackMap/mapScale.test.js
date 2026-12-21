import { describe, it, expect } from 'vitest';
import {
  SCALE_STEPS,
  computeScaleBarInfo,
  computeAdaptiveCarScale,
  computeZoomVisuals,
} from './mapScale';

describe('computeScaleBarInfo', () => {
  const baseScene = { metersPerVbUnit: 1, vbWidth: 1000 };

  it('returns null without a physical scene scale', () => {
    expect(computeScaleBarInfo({ svgData: null, zoomK: 1, containerWidth: 500 })).toBeNull();
    expect(computeScaleBarInfo({ svgData: {}, zoomK: 1, containerWidth: 500 })).toBeNull();
    expect(computeScaleBarInfo({ svgData: { metersPerVbUnit: 0, vbWidth: 1000 }, zoomK: 1, containerWidth: 500 })).toBeNull();
  });

  it('chooses the largest step near the target width and labels meters', () => {
    // 1 vb unit = 1 m, 500px / 1000 vb units => 2 m per screen px, target 75px => 150 m => 100 m step
    expect(computeScaleBarInfo({ svgData: baseScene, zoomK: 1, containerWidth: 500 })).toEqual({
      widthPx: 50,
      label: '100 m',
    });
  });

  it('labels kilometre steps', () => {
    const svgData = { metersPerVbUnit: 10, vbWidth: 1000 };
    expect(computeScaleBarInfo({ svgData, zoomK: 1, containerWidth: 500 })).toEqual({
      widthPx: 50,
      label: '1 km',
    });
  });

  it('shrinks the real-world distance as zoom increases', () => {
    expect(computeScaleBarInfo({ svgData: baseScene, zoomK: 2, containerWidth: 500 })).toEqual({
      widthPx: 50,
      label: '50 m',
    });
  });

  it('falls back to defaults for zero zoom and missing container width', () => {
    const expected = { widthPx: 50, label: '100 m' };
    expect(computeScaleBarInfo({ svgData: baseScene, zoomK: 0, containerWidth: 500 })).toEqual(expected);
    expect(computeScaleBarInfo({ svgData: baseScene, zoomK: 1, containerWidth: 0 })).toEqual(expected);
    expect(computeScaleBarInfo({ svgData: baseScene, zoomK: 1, containerWidth: undefined })).toEqual(expected);
  });

  it('clamps the bar width to 30..130px at extreme scales', () => {
    const tiny = computeScaleBarInfo({
      svgData: { metersPerVbUnit: 1e-9, vbWidth: 1000 },
      zoomK: 1,
      containerWidth: 500,
    });
    expect(tiny).toEqual({ widthPx: 130, label: '1 m' });

    const huge = computeScaleBarInfo({
      svgData: { metersPerVbUnit: 1e6, vbWidth: 1000 },
      zoomK: 1,
      containerWidth: 500,
    });
    expect(huge).toEqual({ widthPx: 30, label: '5 km' });
  });

  it('exposes the ascending scale steps', () => {
    expect(SCALE_STEPS[0]).toBe(1);
    expect(SCALE_STEPS[SCALE_STEPS.length - 1]).toBe(5000);
    expect([...SCALE_STEPS].sort((a, b) => a - b)).toEqual(SCALE_STEPS);
  });
});

describe('computeAdaptiveCarScale', () => {
  it('keeps the minimum on-screen size for realistic GPS scales', () => {
    // 18px / (20 path units * 0.5 px-per-vb-unit * zoom 1) = 1.8
    const svgData = { vbWidth: 1000, realisticCarScale: 0.02 };
    expect(computeAdaptiveCarScale({
      zoomK: 1,
      svgData,
      containerWidth: 500,
      mapMode: 'gps',
      trackBounds: null,
    })).toBeCloseTo(1.8, 6);
  });

  it('scales the minimum size down with zoom until the realistic scale wins', () => {
    const svgData = { vbWidth: 1000, realisticCarScale: 0.02 };
    expect(computeAdaptiveCarScale({
      zoomK: 10,
      svgData,
      containerWidth: 500,
      mapMode: 'gps',
      trackBounds: null,
    })).toBeCloseTo(0.18, 6);

    expect(computeAdaptiveCarScale({
      zoomK: 100,
      svgData,
      containerWidth: 500,
      mapMode: 'gps',
      trackBounds: null,
    })).toBe(0.02);
  });

  it('uses track width scale and schematic bounds in schematic mode', () => {
    // realistic = trackWidthVbUnits / 12 = 24 / 12 = 2; min = 18 / (20 * (500/400) * 1) = 0.72
    expect(computeAdaptiveCarScale({
      zoomK: 1,
      svgData: { vbWidth: 1000, realisticCarScale: 0.02 },
      containerWidth: 500,
      mapMode: 'schematic',
      trackBounds: { vbWidth: 400, trackWidthVbUnits: 24 },
    })).toBe(2);

    // Narrow track: realistic = 2 / 12; min at zoom 100 = 18 / (20 * 0.5 * 100) = 0.018
    expect(computeAdaptiveCarScale({
      zoomK: 100,
      svgData: null,
      containerWidth: 500,
      mapMode: 'schematic',
      trackBounds: { vbWidth: 1000, trackWidthVbUnits: 2 },
    })).toBeCloseTo(2 / 12, 6);
  });

  it('falls back to GPS math when schematic bounds are missing', () => {
    const result = computeAdaptiveCarScale({
      zoomK: 1,
      svgData: { vbWidth: 1000, realisticCarScale: 0.05 },
      containerWidth: 500,
      mapMode: 'schematic',
      trackBounds: null,
    });
    expect(result).toBeCloseTo(1.8, 6);
  });

  it('handles missing scene, width and zoom', () => {
    expect(computeAdaptiveCarScale({
      zoomK: 0,
      svgData: null,
      containerWidth: 0,
      mapMode: 'gps',
      trackBounds: null,
    })).toBeCloseTo(1.8, 6);
  });
});

describe('computeZoomVisuals', () => {
  it('returns base stroke and radius values at zoom 1', () => {
    expect(computeZoomVisuals(1)).toEqual({ pathStroke: 4, circleStroke: 2, circleR: 8 });
  });

  it('keeps visual thickness constant across zoom levels', () => {
    const visuals = computeZoomVisuals(4);
    expect(visuals.pathStroke).toBeCloseTo(0.5, 6);
    expect(visuals.circleStroke).toBeCloseTo(0.25, 6);
    expect(visuals.circleR).toBeCloseTo(1, 6);
  });

  it('treats missing or zero zoom as zoom 1', () => {
    const base = { pathStroke: 4, circleStroke: 2, circleR: 8 };
    expect(computeZoomVisuals(0)).toEqual(base);
    expect(computeZoomVisuals(undefined)).toEqual(base);
  });
});
