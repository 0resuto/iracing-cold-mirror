import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@0resuto/ui-kit';
import { TelemetryChart } from '../TelemetryChart';
import { useAppStore } from '../../store/useAppStore';
import * as telemetryHook from '../../features/telemetry/useTelemetryData';
import * as queries from '../../api/queries';

vi.mock('recharts', async () => {
  const React = await import('react');
  const Container = ({ children }) => React.createElement('div', { 'data-testid': 'recharts-container' }, children);
  const Chart = ({ children }) => React.createElement('svg', { 'data-testid': 'recharts-chart' }, children);
  const Null = () => null;

  return {
    ResponsiveContainer: Container,
    AreaChart: Chart,
    LineChart: Chart,
    Area: Null,
    Line: Null,
    XAxis: Null,
    YAxis: Null,
    CartesianGrid: Null,
    Tooltip: Null,
    ReferenceLine: Null,
    Brush: Null,
  };
});

vi.mock('../../features/telemetry/useTelemetryData', () => ({
  useTelemetryData: vi.fn(),
}));

vi.mock('../../api/queries', () => ({
  useHistoryQuery: vi.fn(),
}));

const lapData = [
  {
    lap_dist_pct: 0, session_time: 0, speed: 100, rpm: 5000, gear: 2,
    throttle: 1, brake: 0, steering_angle: 0, wheel_angle: 0, slip_angle: 0,
    tc_active: 0, abs_active: 0, wheel_lock: 0,
  },
  {
    lap_dist_pct: 0.5, session_time: 45, speed: 200, rpm: 7000, gear: 4,
    throttle: 1, brake: 0, steering_angle: 0.1, wheel_angle: 0.2, slip_angle: 0.05,
    tc_active: 1, abs_active: 0, wheel_lock: 0,
  },
  {
    lap_dist_pct: 1, session_time: 90, speed: 150, rpm: 6000, gear: 3,
    throttle: 0, brake: 1, steering_angle: -0.1, wheel_angle: -0.2, slip_angle: -0.05,
    tc_active: 0, abs_active: 1, wheel_lock: 0,
  },
];

const referenceData = [
  { lap_dist_pct: 0, session_time: 0, speed: 110, rpm: 5200, gear: 2, throttle: 1, brake: 0, wheel_angle: 0, slip_angle: 0 },
  { lap_dist_pct: 0.5, session_time: 43, speed: 210, rpm: 7200, gear: 4, throttle: 1, brake: 0, wheel_angle: 0.1, slip_angle: 0.02 },
  { lap_dist_pct: 1, session_time: 88, speed: 160, rpm: 6100, gear: 3, throttle: 0, brake: 1, wheel_angle: -0.1, slip_angle: 0 },
];

const deltaData = [
  { lap_dist_pct: 0, delta: 0 },
  { lap_dist_pct: 0.5, delta: 0.2 },
  { lap_dist_pct: 1, delta: -0.1 },
];

const selectedLap = {
  id: 102,
  lap_number: 2,
  lap_time: 90,
  track_name: 'Spa',
  car_name: 'GT3',
  sectors: [
    { sector_number: 1, sector_time: 30 },
    { sector_number: 2, sector_time: 30 },
    { sector_number: 3, sector_time: 30 },
  ],
};

const players = [
  {
    id: 1,
    name: 'Alice',
    sessions: [
      {
        id: 11,
        track_name: 'Spa',
        car_name: 'GT3',
        duration_seconds: 600,
        laps: [
          { id: 101, lap_number: 1, lap_time: 91.5 },
          { id: 102, lap_number: 2, lap_time: 90.0 },
        ],
      },
    ],
  },
];

const baseTelemetry = {
  lapData,
  referenceData,
  deltaData,
  selectedLap,
  activeRefId: 101,
  players,
  isLive: false,
  currentSession: null,
  trackLength: 7000,
};

function renderChart() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <ToastProvider>
      <QueryClientProvider client={queryClient}>
        <TelemetryChart />
      </QueryClientProvider>
    </ToastProvider>
  );
}

describe('TelemetryChart', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
    vi.clearAllMocks();
    telemetryHook.useTelemetryData.mockReturnValue(baseTelemetry);
    queries.useHistoryQuery.mockReturnValue({ data: players, isLoading: false });
  });

  it('renders the empty state when there is no lap data', () => {
    telemetryHook.useTelemetryData.mockReturnValue({ ...baseTelemetry, lapData: [] });

    renderChart();

    expect(screen.getByText('NO TELEMETRY DATA AVAILABLE')).toBeInTheDocument();
    expect(screen.queryByTitle('Toggle speed chart')).not.toBeInTheDocument();
  });

  it('renders lap controls, reference selector and all chart panels with data', () => {
    renderChart();

    expect(screen.getByTitle('Select track, session or lap')).toBeInTheDocument();
    expect(screen.getByText('Lap 2')).toBeInTheDocument();
    expect(screen.getByText('90.00s')).toBeInTheDocument();
    expect(screen.getByText('Ref:')).toBeInTheDocument();

    ['speed', 'throttle', 'brake', 'steering', 'slip', 'delta'].forEach(id => {
      expect(screen.getByTitle(`Toggle ${id} chart`)).toBeInTheDocument();
    });

    expect(screen.getByText('DELTA (s)')).toBeInTheDocument();
    expect(screen.getByText('SPEED (km/h)')).toBeInTheDocument();
    expect(screen.getByText('THROTTLE (%)')).toBeInTheDocument();
    expect(screen.getByText('BRAKE (%)')).toBeInTheDocument();
    expect(screen.getByText('STEERING (deg)')).toBeInTheDocument();
    expect(screen.getByText('SLIP ANGLE (deg)')).toBeInTheDocument();
    expect(screen.getAllByTestId('recharts-container')).toHaveLength(7);
  });

  it('shows Outlap in the lap button when the selected lap has no lap time', () => {
    telemetryHook.useTelemetryData.mockReturnValue({
      ...baseTelemetry,
      selectedLap: { ...selectedLap, lap_time: 0 },
    });

    renderChart();

    expect(screen.getByText('Lap 2')).toBeInTheDocument();
    expect(screen.getByText('Outlap')).toBeInTheDocument();
    expect(screen.queryByText('90.00s')).not.toBeInTheDocument();
  });

  it('toggles chart visibility and updates toggle styling', () => {
    renderChart();

    const throttleToggle = screen.getByTitle('Toggle throttle chart');
    expect(throttleToggle.className).toContain('font-extrabold');
    expect(screen.getByText('THROTTLE (%)')).toBeInTheDocument();

    fireEvent.click(throttleToggle);
    expect(screen.queryByText('THROTTLE (%)')).not.toBeInTheDocument();
    expect(throttleToggle.className).toContain('opacity-40');
    expect(screen.getAllByTestId('recharts-container')).toHaveLength(6);

    fireEvent.click(screen.getByTitle('Toggle delta chart'));
    expect(screen.queryByText('DELTA (s)')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('recharts-container')).toHaveLength(4);

    fireEvent.click(throttleToggle);
    expect(screen.getByText('THROTTLE (%)')).toBeInTheDocument();
    expect(throttleToggle.className).toContain('font-extrabold');
    expect(screen.getAllByTestId('recharts-container')).toHaveLength(5);
  });

  it('lists grouped reference options and updates the store when one is selected', () => {
    renderChart();

    const trigger = screen.getByText('Lap 1 (91.50s)').closest('button');
    expect(trigger).not.toBeNull();
    fireEvent.click(trigger);

    expect(screen.getByText('Alice (Session 11)')).toBeInTheDocument();
    expect(screen.getAllByText('Lap 1 (91.50s)')).toHaveLength(2);
    expect(screen.getByText('★ Lap 2 (90.00s)')).toBeInTheDocument();

    fireEvent.click(screen.getByText('★ Lap 2 (90.00s)'));
    expect(useAppStore.getState().referenceLapId).toBe(102);
  });

  it('opens and closes the session select modal from the lap button', () => {
    renderChart();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Select track, session or lap'));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText('Select Track & Session')).toBeInTheDocument();
    expect(within(dialog).getByPlaceholderText('Search track, driver, car...')).toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Close modal'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('offers the track/session button and hides reference options when no lap is selected', () => {
    telemetryHook.useTelemetryData.mockReturnValue({
      ...baseTelemetry,
      selectedLap: null,
      activeRefId: null,
    });

    renderChart();

    expect(screen.queryByText('Ref:')).not.toBeInTheDocument();

    const selectButton = screen.getByRole('button', { name: /Select Track & Session/i });
    fireEvent.click(selectButton);

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByPlaceholderText('Search track, driver, car...')).toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Close modal'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('tracks hover state in the app store from the charts container', () => {
    const { container } = renderChart();
    const scrollContainer = container.querySelector('.custom-scrollbar');
    expect(scrollContainer).not.toBeNull();

    fireEvent.mouseEnter(scrollContainer);
    expect(useAppStore.getState().isUserHovering).toBe(true);

    fireEvent.mouseLeave(scrollContainer);
    expect(useAppStore.getState().isUserHovering).toBe(false);

    fireEvent.touchStart(scrollContainer);
    expect(useAppStore.getState().isUserHovering).toBe(true);

    fireEvent.touchEnd(scrollContainer);
    expect(useAppStore.getState().isUserHovering).toBe(false);
  });
});
