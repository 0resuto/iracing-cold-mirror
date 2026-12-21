import React from 'react';
import { describe, it, expect, beforeEach, beforeAll, afterAll, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { TrackMap } from './index';
import { useAppStore } from '../../store/useAppStore';
import * as queries from '../../api/queries';
import { useTelemetryData } from '../../features/telemetry/useTelemetryData';
import { getPathBounds } from '../../features/tracks/trackGeometry';

vi.mock('../../api/queries', () => ({
  useTrackQuery: vi.fn(),
}));

vi.mock('../../features/telemetry/useTelemetryData', () => ({
  useTelemetryData: vi.fn(),
}));

const TRACK_PERIMETER = 400;

// Parametric square centerline (perimeter 400) used to stub SVG path sampling.
function pointOnSquareTrack(length) {
  const len = ((length % TRACK_PERIMETER) + TRACK_PERIMETER) % TRACK_PERIMETER;
  if (len <= 100) return { x: len, y: 0 };
  if (len <= 200) return { x: 100, y: len - 100 };
  if (len <= 300) return { x: 300 - len, y: 100 };
  return { x: 0, y: 400 - len };
}

let originalGetTotalLength;
let originalGetPointAtLength;

beforeAll(() => {
  originalGetTotalLength = SVGElement.prototype.getTotalLength;
  originalGetPointAtLength = SVGElement.prototype.getPointAtLength;
  SVGElement.prototype.getTotalLength = () => TRACK_PERIMETER;
  SVGElement.prototype.getPointAtLength = function (length) {
    return pointOnSquareTrack(length);
  };
});

afterAll(() => {
  if (originalGetTotalLength === undefined) {
    delete SVGElement.prototype.getTotalLength;
  } else {
    SVGElement.prototype.getTotalLength = originalGetTotalLength;
  }
  if (originalGetPointAtLength === undefined) {
    delete SVGElement.prototype.getPointAtLength;
  } else {
    SVGElement.prototype.getPointAtLength = originalGetPointAtLength;
  }
});

const LAP_POINTS = Array.from({ length: 21 }, (_, i) => {
  const pct = i / 20;
  const angle = pct * Math.PI * 2;
  return {
    session_time: 10 + pct * 90,
    lap_dist_pct: pct,
    lat: 40 + Math.sin(angle) * 0.01,
    lon: -75 + Math.cos(angle) * 0.01,
    speed: 50 + pct * 100,
    slip_angle: 0,
  };
});

const REF_POINTS = Array.from({ length: 21 }, (_, i) => {
  const pct = i / 20;
  const angle = pct * Math.PI * 2 + 0.1;
  return {
    session_time: 20 + pct * 88,
    lap_dist_pct: pct,
    lat: 40 + Math.sin(angle) * 0.012,
    lon: -75 + Math.cos(angle) * 0.012,
    speed: 55 + pct * 95,
  };
});

const DELTA_DATA = [
  { lap_dist_pct: 0.1, delta: -0.2 },
  { lap_dist_pct: 0.5, delta: 0.1 },
  { lap_dist_pct: 0.9, delta: 0.3 },
];

const SELECTED_LAP = {
  id: 101,
  lap_number: 1,
  lap_time: 90,
  track_name: 'Test Circuit',
  sectors: [
    { sector_number: 1, sector_time: 30 },
    { sector_number: 2, sector_time: 30 },
    { sector_number: 3, sector_time: 30 },
  ],
};

const TRACK_DEF = {
  display_name: 'Test Circuit',
  track_width_m: 12,
  svg_path: 'M 0 0 L 100 0 L 100 100 L 0 100 Z',
  svg_path_outside: 'M -10 -10 L 110 -10 L 110 110 L -10 110 Z',
  start_finish: {
    point: { length: 0 },
    direction: 'clockwise',
    line: 'M 0 0 L 0 10',
    arrow: 'M 0 0 L 5 5 L 0 10 Z',
  },
  turns: [
    { turn_number: 1, label: 'T1', apex_pct: 0.25, x: 100, y: 0 },
    { turn_number: 2, apex_pct: 0.75, x: 0, y: 100 },
  ],
  turn_labels: [{ x: 100, y: 5, name: 'Turn One' }],
};

const BASE_TELEMETRY = {
  lapData: LAP_POINTS,
  referenceData: REF_POINTS,
  deltaData: DELTA_DATA,
  selectedLap: SELECTED_LAP,
  isLive: false,
  currentSession: { track_name: 'Test Circuit', track_length: 4000 },
};

function selectOption(triggerLabel, optionLabel) {
  fireEvent.click(screen.getByRole('button', { name: triggerLabel }));
  const options = screen.getAllByText(optionLabel);
  fireEvent.click(options[options.length - 1]);
}

function getCarScaleGroups(container) {
  return container.querySelectorAll('.car-scale');
}

// The toolbar Select triggers render small lucide icon SVGs, so select the map
// viewport SVG by its preserveAspectRatio attribute.
function getMapSvg(container) {
  return container.querySelector('svg[preserveAspectRatio="xMidYMid meet"]');
}

function getCarTransform(carGroup) {
  return carGroup.parentElement.getAttribute('transform');
}

describe('TrackMap', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
    vi.clearAllMocks();
    queries.useTrackQuery.mockReturnValue({ data: TRACK_DEF });
    useTelemetryData.mockReturnValue(BASE_TELEMETRY);
  });

  it('exports a memoized component', () => {
    expect(TrackMap.$$typeof).toBe(Symbol.for('react.memo'));
  });

  it('shows the empty-state prompt when no lap is selected', () => {
    useTelemetryData.mockReturnValue({
      ...BASE_TELEMETRY,
      lapData: [],
      referenceData: [],
      deltaData: [],
      selectedLap: null,
      currentSession: null,
    });

    render(<TrackMap />);

    expect(screen.getByText('Select a lap to view map')).toBeInTheDocument();
    expect(screen.getByText(/Progress: 0\.0%/)).toBeInTheDocument();
    expect(screen.getByText(/Time: 0\.0s \/ 0\.0s/)).toBeInTheDocument();
    expect(queries.useTrackQuery).toHaveBeenCalledWith(null);
  });

  it('shows the live waiting state when there is no live GPS data', () => {
    useTelemetryData.mockReturnValue({
      ...BASE_TELEMETRY,
      lapData: [],
      referenceData: [],
      deltaData: [],
      selectedLap: null,
      isLive: true,
      currentSession: null,
    });

    render(<TrackMap />);

    expect(screen.getByText('Waiting for live GPS data...')).toBeInTheDocument();
  });

  it('shows the missing-track-data message when no GPS or centerline data exists', () => {
    useTelemetryData.mockReturnValue({
      ...BASE_TELEMETRY,
      lapData: [],
      referenceData: [],
      deltaData: [],
    });
    queries.useTrackQuery.mockReturnValue({ data: null });

    render(<TrackMap />);

    expect(screen.getByText('Track data is missing')).toBeInTheDocument();
    expect(screen.getByText('No GPS or centerline map available for this track')).toBeInTheDocument();
  });

  it('renders the GPS scene with trajectories, sectors, turns, cars and scale bar', () => {
    const { container } = render(<TrackMap />);

    expect(queries.useTrackQuery).toHaveBeenCalledWith('Test Circuit');
    const svg = getMapSvg(container);
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('viewBox', '0 0 1000 1000');

    // Reference + current lap trajectories
    expect(container.querySelector('path[stroke="rgba(56, 189, 248, 0.45)"]')).not.toBeNull();
    expect(container.querySelector('path[stroke="var(--color-accent-red)"]')).not.toBeNull();

    // Sector boundaries (3 sectors => 2 boundaries)
    expect(container.querySelectorAll('circle[stroke="var(--color-accent-blue)"]')).toHaveLength(2);

    // Turn markers (label falls back to turn number)
    expect(screen.getByText('T1')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();

    // Official underlay aligned to GPS via similarity transform
    expect(container.querySelector('g[transform^="matrix("]')).not.toBeNull();
    expect(container.querySelectorAll('.track-asphalt-ribbon-dual')).toHaveLength(1);

    // Ghost + primary car markers
    const cars = getCarScaleGroups(container);
    expect(cars).toHaveLength(2);
    expect(cars[0].style.opacity).toBe('0.5');
    expect(cars[1].style.opacity).toBe('1');

    // Scale bar HUD and footer readout
    expect(screen.getByText(/^\d+(\.\d+)? (m|km)$/)).toBeInTheDocument();
    expect(screen.getByText(/Progress: 0\.0%/)).toBeInTheDocument();
    expect(screen.getByText(/Time: 0\.0s \/ 90\.0s/)).toBeInTheDocument();
    expect(screen.queryByText('Schematic Map')).not.toBeInTheDocument();
  });

  it('switches between GPS and schematic map modes', () => {
    const { container } = render(<TrackMap />);
    expect(getMapSvg(container)).toHaveAttribute('viewBox', '0 0 1000 1000');

    selectOption('GPS', 'Schematic');

    const schematicSvg = getMapSvg(container);
    const bounds = getPathBounds(TRACK_DEF.svg_path);
    expect(schematicSvg).toHaveAttribute('viewBox', bounds.viewBox);
    expect(screen.getByText('Test Circuit')).toBeInTheDocument();
    expect(container.querySelector('.track-asphalt-ribbon-dual')).not.toBeNull();
    expect(container.querySelector('.track-start-finish')).not.toBeNull();
    expect(container.querySelector('.track-turn-labels')).not.toBeNull();
    expect(container.querySelector('.track-turn-badges')).not.toBeNull();
    expect(screen.getByText('Turn One')).toBeInTheDocument();
    expect(getCarScaleGroups(container)).toHaveLength(2);

    // GPS-only layers and scale bar are hidden in schematic mode
    expect(container.querySelector('path[stroke="var(--color-accent-red)"]')).toBeNull();
    expect(screen.queryByText(/^\d+(\.\d+)? (m|km)$/)).not.toBeInTheDocument();

    // Background rect covers the schematic bounds
    const bgRect = schematicSvg.querySelector('rect');
    expect(Number(bgRect.getAttribute('x'))).toBeCloseTo(bounds.vbX, 6);
    expect(Number(bgRect.getAttribute('y'))).toBeCloseTo(bounds.vbY, 6);
    expect(Number(bgRect.getAttribute('width'))).toBeCloseTo(bounds.vbWidth, 6);
    expect(Number(bgRect.getAttribute('height'))).toBeCloseTo(bounds.vbHeight, 6);

    selectOption('Schematic', 'GPS');

    expect(getMapSvg(container)).toHaveAttribute('viewBox', '0 0 1000 1000');
    expect(screen.queryByText('Test Circuit')).not.toBeInTheDocument();
    expect(container.querySelector('path[stroke="var(--color-accent-red)"]')).not.toBeNull();
    expect(screen.getByText(/^\d+(\.\d+)? (m|km)$/)).toBeInTheDocument();
  });

  it('switches color mode and renders the legend and colored lap segments', () => {
    const { container } = render(<TrackMap />);
    expect(screen.queryByText('Slow')).not.toBeInTheDocument();

    selectOption('Default', 'Speed');

    expect(screen.getByText('Slow')).toBeInTheDocument();
    expect(screen.getByText('Fast')).toBeInTheDocument();
    expect(container.querySelectorAll('path[stroke^="hsl("]').length).toBeGreaterThan(0);
    expect(container.querySelector('path[stroke="var(--color-accent-red)"]')).toBeNull();

    selectOption('Speed', 'Delta');

    expect(screen.getByText('+ Δ')).toBeInTheDocument();
    expect(screen.getByText('- Δ')).toBeInTheDocument();
    expect(container.querySelectorAll('path[stroke^="hsl("]').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('path[stroke="gray"]')).toHaveLength(0);
  });

  it('updates car markers and footer when hoveredData changes', () => {
    const { container } = render(<TrackMap />);
    const cars = getCarScaleGroups(container);
    const primaryCar = cars[1];
    const ghostCar = cars[0];
    const initialPrimary = getCarTransform(primaryCar);
    const initialGhost = getCarTransform(ghostCar);

    // Moving cars (speed > 5) render a speed arrow polygon
    expect(primaryCar.querySelectorAll('polygon')).toHaveLength(1);
    expect(ghostCar.querySelectorAll('polygon')).toHaveLength(1);

    const hoveredPoint = LAP_POINTS[10]; // lap_dist_pct 0.5, session_time 55, speed 100
    act(() => {
      useAppStore.getState().setHoveredData(hoveredPoint);
    });

    expect(getCarTransform(primaryCar)).not.toBe(initialPrimary);
    expect(getCarTransform(ghostCar)).not.toBe(initialGhost);
    expect(screen.getByText(/Progress: 50\.0%/)).toBeInTheDocument();
    expect(screen.getByText(/Time: 45\.0s \/ 90\.0s/)).toBeInTheDocument();

    // Stationary car hides the speed arrow
    act(() => {
      useAppStore.getState().setHoveredData({ ...hoveredPoint, speed: 2 });
    });
    expect(primaryCar.querySelectorAll('polygon')).toHaveLength(0);
    expect(ghostCar.querySelectorAll('polygon')).toHaveLength(1);

    // Hovered data with only lap_dist_pct snaps to the nearest lap point
    act(() => {
      useAppStore.getState().setHoveredData(LAP_POINTS[5]);
    });
    const snappedPrimary = getCarTransform(primaryCar);

    act(() => {
      useAppStore.getState().setHoveredData({
        session_time: 10 + 0.26 * 90,
        lap_dist_pct: 0.26,
      });
    });
    expect(getCarTransform(primaryCar)).toBe(snappedPrimary);
    expect(screen.getByText(/Progress: 26\.0%/)).toBeInTheDocument();

    // Clearing hovered data returns the car to the lap start
    act(() => {
      useAppStore.getState().setHoveredData(null);
    });
    expect(getCarTransform(primaryCar)).toBe(initialPrimary);
    expect(getCarTransform(ghostCar)).toBe(initialGhost);
    expect(screen.getByText(/Progress: 0\.0%/)).toBeInTheDocument();
  });

  it('moves the schematic cars with hoveredData', () => {
    const { container } = render(<TrackMap />);

    selectOption('GPS', 'Schematic');

    const cars = getCarScaleGroups(container);
    const primaryBefore = getCarTransform(cars[1]);
    const ghostBefore = getCarTransform(cars[0]);

    act(() => {
      useAppStore.getState().setHoveredData({
        session_time: 10 + 0.75 * 90,
        lap_dist_pct: 0.75,
        speed: 80,
      });
    });

    expect(getCarTransform(cars[1])).not.toBe(primaryBefore);
    expect(getCarTransform(cars[0])).not.toBe(ghostBefore);
    expect(cars[1].querySelectorAll('polygon')).toHaveLength(1);
    expect(screen.getByText(/Progress: 75\.0%/)).toBeInTheDocument();
  });

  it('renders live telemetry using the reference GPS bounds and auto-centers', () => {
    useTelemetryData.mockReturnValue({ ...BASE_TELEMETRY, isLive: true });

    const { container } = render(<TrackMap />);

    const mapSvg = getMapSvg(container);
    expect(mapSvg).not.toBeNull();
    expect(screen.queryByText('Waiting for live GPS data...')).not.toBeInTheDocument();
    expect(getCarScaleGroups(container)).toHaveLength(2);

    const gTransform = mapSvg.querySelector('g').getAttribute('transform');
    expect(gTransform).toMatch(/^translate\(/);
    expect(gTransform).not.toBe('translate(0,0) scale(1)');
  });
});
