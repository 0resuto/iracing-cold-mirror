import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { LiveDashboard } from './LiveDashboard';
import { useLiveStore } from '../../store/useLiveStore';
import { useAppStore } from '../../store/useAppStore';

const DRIVER_COUNT = 10;
const PLAYER_CAR_IDX = 5;

const sessionDrivers = Array.from({ length: DRIVER_COUNT }, (_, idx) => ({
  CarIdx: idx,
  UserName: `Driver ${idx}`,
  CarNumberRaw: String(10 + idx),
  CarNumber: String(10 + idx),
  CarScreenName: `Car ${idx}`,
  CarScreenNameShort: `Car ${idx}`,
  CarClassShortName: 'GT3',
  CarClassColor: 0xff0000,
  LicLevel: 10,
  LicString: 'A 4.0',
  IRating: 2500 - idx * 100,
  IsPaceCar: false,
  IsSpectator: false,
}));

const buildTelemetry = () => {
  const grid = {};
  for (let idx = 0; idx < DRIVER_COUNT; idx += 1) {
    grid[idx] = {
      Position: idx + 1,
      ClassPosition: idx + 1,
      LapDistPct: 0.05 + idx * 0.09,
      Lap: 4,
      LastLapTime: 92.1 - idx * 0.1,
      BestLapTime: 91.8 - idx * 0.1,
      F2Time: idx * 1.5,
      CarClassShortName: 'GT3',
      CarClassColor: 0xff0000,
    };
  }

  return {
    playerCarIdx: PLAYER_CAR_IDX,
    player_name: `Driver ${PLAYER_CAR_IDX}`,
    Lap: 4,
    LapDistPct: 0.42,
    LapCurrentLapTime: 45.2,
    SessionFlags: 0,
    Speed: 55,
    Throttle: 0.85,
    Brake: 0,
    Clutch: 0,
    Gear: 4,
    SteeringWheelAngle: 0.02,
    FuelLevel: 42.5,
    FuelUsePerHour: 21.3,
    AirTemp: 24,
    TrackTemp: 31,
    WindVel: 3.2,
    WindDir: 0.4,
    Yaw: 0.1,
    YawNorth: 0.2,
    grid,
  };
};

const seedLiveTelemetry = () => {
  useLiveStore.setState({
    latestTelemetry: buildTelemetry(),
    sessionDrivers,
    sessionData: null,
    trackLength: 4000,
    isStreaming: true,
  });
};

// Newly mounted widgets subscribe to the TelemetryProvider store and wait for the next
// telemetry update (as the live WebSocket stream would deliver) before rendering rows.
const pushTelemetryUpdate = () => {
  act(() => {
    useLiveStore.setState({ latestTelemetry: buildTelemetry() });
  });
};

describe('LiveDashboard', () => {
  beforeEach(() => {
    useLiveStore.setState(useLiveStore.getInitialState(), true);
    useAppStore.setState(useAppStore.getInitialState(), true);
  });

  it('renders the disconnected empty state when there is no telemetry or stream', () => {
    render(<LiveDashboard />);

    expect(screen.getByText('Live Telemetry Disconnected')).toBeInTheDocument();
    expect(screen.getByText('Waiting for WebSocket stream at /api/v1/ws/telemetry/live')).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Standings' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Relative' })).not.toBeInTheDocument();
  });

  it('renders standings by default and switches between standings and relative tabs', () => {
    seedLiveTelemetry();

    render(<LiveDashboard />);

    const standingsTab = screen.getByRole('radio', { name: 'Standings' });
    const relativeTab = screen.getByRole('radio', { name: 'Relative' });

    expect(standingsTab).toHaveAttribute('aria-checked', 'true');
    expect(relativeTab).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('C.Pos')).toBeInTheDocument();
    expect(screen.getByText('Driver 0')).toBeInTheDocument();
    expect(screen.getByText('Driver 9')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Group by Class' })).toBeInTheDocument();

    fireEvent.click(relativeTab);
    pushTelemetryUpdate();

    expect(screen.getByRole('radio', { name: 'Relative' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Standings' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByText('C.Pos')).not.toBeInTheDocument();
    expect(screen.getByText('Delta')).toBeInTheDocument();
    expect(screen.getByText(`Driver ${PLAYER_CAR_IDX}`)).toBeInTheDocument();
    expect(screen.queryByText('Driver 0')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Group by Class' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Standings' }));
    pushTelemetryUpdate();

    expect(screen.getByRole('radio', { name: 'Standings' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('C.Pos')).toBeInTheDocument();
    expect(screen.getByText('Driver 0')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Group by Class' })).toBeInTheDocument();
  });

  it('toggles the group by class checkbox and the delta reference mode control', () => {
    seedLiveTelemetry();

    render(<LiveDashboard />);

    const groupByClass = screen.getByRole('checkbox', { name: 'Group by Class' });
    expect(groupByClass).toBeChecked();
    fireEvent.click(groupByClass);
    expect(groupByClass).not.toBeChecked();

    expect(useAppStore.getState().liveDeltaReferenceMode).toBe('optimal');
    fireEvent.click(screen.getByRole('button', { name: 'Optimal Lap (OPT)' }));
    fireEvent.click(screen.getByText('Personal Best (PB)'));

    expect(useAppStore.getState().liveDeltaReferenceMode).toBe('personalBest');
    expect(screen.getByRole('button', { name: 'Personal Best (PB)' })).toBeInTheDocument();
  });
});
