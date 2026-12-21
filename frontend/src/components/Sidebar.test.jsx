import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { ToastProvider } from '@0resuto/ui-kit';
import { useNavigate, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { useAppStore } from '../store/useAppStore';
import { useLiveStore } from '../store/useLiveStore';
import { useAuthStore } from '../store/useAuthStore';
import * as queries from '../api/queries';

vi.mock('../api/queries', () => ({
  useHistoryQuery: vi.fn(),
  useIdealLapQuery: vi.fn(),
  useSystemInfoQuery: vi.fn(),
  useDeleteSessionMutation: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: vi.fn(),
  useLocation: vi.fn(),
}));

const mockPlayers = [
  {
    id: 1,
    name: 'Max Verstappen',
    sessions: [
      {
        id: 10,
        track_name: 'Spa-Francorchamps',
        car_name: 'Porsche 911 GT3 R',
        start_time: '2026-09-01T12:00:00Z',
        duration_seconds: 1200,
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
        start_time: '2026-09-03T15:00:00Z',
        duration_seconds: 900,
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
        start_time: '2026-09-02T10:00:00Z',
        duration_seconds: 1000,
        laps: [
          { id: 110, lap_number: 1, lap_time: 95.0 },
          { id: 111, lap_number: 2, lap_time: 94.2 },
        ],
      },
      {
        id: 13,
        track_name: 'Spa-Francorchamps',
        car_name: 'Porsche 911 GT3 R',
        start_time: '2026-09-04T10:00:00Z',
        duration_seconds: 800,
        laps: [
          { id: 130, lap_number: 1, lap_time: 139.0 },
          { id: 131, lap_number: 2, lap_time: 138.2 },
        ],
      },
    ],
  },
];

const mockSystemInfo = {
  auth_enabled: true,
  total_players: 3,
  total_sessions: 5,
  total_laps: 120,
  last_upload: {
    track_name: 'Spa-Francorchamps',
    created_at: '2026-09-01T12:00:00Z',
    player_name: 'Max Verstappen',
    total_laps: 24,
  },
};

let navigate;

const renderSidebar = () => render(
  <ToastProvider>
    <Sidebar />
  </ToastProvider>
);

describe('Sidebar', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    useAppStore.setState(useAppStore.getInitialState(), true);
    useLiveStore.setState(useLiveStore.getInitialState(), true);
    useAuthStore.getState().logout();

    navigate = vi.fn();
    useNavigate.mockReturnValue(navigate);
    useLocation.mockReturnValue({ pathname: '/history' });

    queries.useHistoryQuery.mockReturnValue({
      data: mockPlayers,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
      isFetching: false,
    });
    queries.useIdealLapQuery.mockReturnValue({ data: null });
    queries.useSystemInfoQuery.mockReturnValue({
      data: mockSystemInfo,
      isLoading: false,
      isError: false,
    });
  });

  describe('history route', () => {
    it('renders rail navigation and the history drawer with players, sessions and laps', () => {
      queries.useIdealLapQuery.mockReturnValue({ data: { ideal_lap_time: 136.789 } });

      renderSidebar();

      // Rail navigation actions
      expect(screen.getByTitle('Expand Side Menu')).toBeInTheDocument();
      expect(screen.getByTitle('History')).toBeInTheDocument();
      expect(screen.getByTitle('Live Telemetry')).toBeInTheDocument();
      expect(screen.getByTitle('Circuit Gallery')).toBeInTheDocument();
      expect(screen.getByTitle('System & Parameters')).toBeInTheDocument();

      // Drawer heading
      const drawer = screen.getByRole('dialog', { name: 'Telemetry History' });
      expect(within(drawer).getByText('Session & Lap Selection')).toBeInTheDocument();
      expect(within(drawer).getByText('Cold Mirror Telemetry')).toBeInTheDocument();

      // Filter controls
      expect(screen.getByPlaceholderText('Search driver, track, car...')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Drivers (2)' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Tracks (3)' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Cars (3)' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Newest' })).toBeInTheDocument();

      // Player cards
      expect(screen.getByText('Max Verstappen')).toBeInTheDocument();
      expect(screen.getByText('Lewis Hamilton')).toBeInTheDocument();
      expect(screen.getAllByText('2 tracks · 2 sess')).toHaveLength(2);

      // Latest session (13) auto-selected: player 2, Spa-Francorchamps, session 13 open
      expect(screen.getByText('Spa-Francorchamps')).toBeInTheDocument();
      expect(screen.getByText('Porsche 911 GT3 R')).toBeInTheDocument();
      expect(screen.getByText('2 laps')).toBeInTheDocument();
      expect(screen.getByText('Lap 1')).toBeInTheDocument();
      expect(screen.getByText('Lap 2')).toBeInTheDocument();
      expect(screen.getByText('139.00s')).toBeInTheDocument();
      expect(screen.getByText('138.20s')).toBeInTheDocument();
      expect(screen.getByText('BEST')).toBeInTheDocument();

      // Theoretical best section
      expect(screen.getByText('Theoretical Best')).toBeInTheDocument();
      expect(screen.getByText('136.79s')).toBeInTheDocument();
    });

    it('auto-selects the first complete lap of the latest session and queries its ideal lap', () => {
      renderSidebar();

      expect(useAppStore.getState().selectedLap).toEqual({
        id: 130,
        lap_number: 1,
        lap_time: 139.0,
        player_id: 2,
        track_name: 'Spa-Francorchamps',
        car_name: 'Porsche 911 GT3 R',
      });
      expect(queries.useIdealLapQuery).toHaveBeenLastCalledWith(2, 'Spa-Francorchamps');
    });

    it('updates the store when selecting a lap in the history tree', () => {
      renderSidebar();

      fireEvent.click(screen.getByText('Lap 2'));

      expect(useAppStore.getState().selectedLap).toEqual({
        id: 131,
        lap_number: 2,
        lap_time: 138.2,
        player_id: 2,
        track_name: 'Spa-Francorchamps',
        car_name: 'Porsche 911 GT3 R',
      });
    });

    it('opens another player accordion and selects one of their laps', () => {
      renderSidebar();

      // Open Max Verstappen, then his Monza track and session
      fireEvent.click(screen.getByText('Max Verstappen'));
      fireEvent.click(screen.getByText('Monza'));
      fireEvent.click(screen.getByText('Ferrari 296 GT3'));
      fireEvent.click(screen.getByText('Lap 2'));

      expect(useAppStore.getState().selectedLap).toEqual({
        id: 121,
        lap_number: 2,
        lap_time: 107.4,
        player_id: 1,
        track_name: 'Monza',
        car_name: 'Ferrari 296 GT3',
      });
    });

    it('narrows results with the search input', () => {
      renderSidebar();

      const searchInput = screen.getByPlaceholderText('Search driver, track, car...');

      fireEvent.change(searchInput, { target: { value: 'monza' } });
      expect(screen.getByText('Max Verstappen')).toBeInTheDocument();
      expect(screen.queryByText('Lewis Hamilton')).not.toBeInTheDocument();
      expect(screen.getByText('1 tracks · 1 sess')).toBeInTheDocument();

      fireEvent.change(searchInput, { target: { value: 'does-not-exist' } });
      expect(screen.getByText('No matching sessions found')).toBeInTheDocument();
      expect(screen.queryByText('Max Verstappen')).not.toBeInTheDocument();
      expect(screen.queryByText('Lewis Hamilton')).not.toBeInTheDocument();
    });

    it('narrows results with the track and driver filters', () => {
      const clickSelectOption = (label) => {
        const option = screen.getAllByText(label).find(el => el.closest('.glass-dropdown'));
        fireEvent.click(option);
      };

      renderSidebar();

      fireEvent.click(screen.getByRole('button', { name: 'Tracks (3)' }));
      clickSelectOption('Silverstone');

      expect(screen.getByText('Lewis Hamilton')).toBeInTheDocument();
      expect(screen.queryByText('Max Verstappen')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Silverstone' })).toBeInTheDocument();

      // Reset track filter, then filter by driver
      fireEvent.click(screen.getByRole('button', { name: 'Silverstone' }));
      clickSelectOption('Tracks (3)');
      fireEvent.click(screen.getByRole('button', { name: 'Drivers (2)' }));
      clickSelectOption('Max Verstappen');

      // Max Verstappen appears as the selected driver label and as the player card header
      expect(screen.getAllByText('Max Verstappen').length).toBeGreaterThan(1);
      expect(screen.queryByText('Lewis Hamilton')).not.toBeInTheDocument();
    });

    it('sorts sessions and tracks with the sort selector', () => {
      renderSidebar();

      // Newest first: session 13 (Spa-Francorchamps) then session 11 (Silverstone)
      const spaBefore = screen.getByText('Spa-Francorchamps');
      const silverstoneBefore = screen.getByText('Silverstone');
      expect(spaBefore.compareDocumentPosition(silverstoneBefore) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Newest' }));
      fireEvent.click(screen.getByText('Fastest'));

      // Fastest first: Silverstone (94.2s session best) before Spa-Francorchamps (138.2s)
      const silverstoneAfter = screen.getByText('Silverstone');
      const spaAfter = screen.getByText('Spa-Francorchamps');
      expect(silverstoneAfter.compareDocumentPosition(spaAfter) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Fastest' })).toBeInTheDocument();
    });

    it('opens and closes the session select modal from the drawer', () => {
      renderSidebar();

      expect(screen.queryByRole('dialog', { name: 'Select Track & Session' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Open Table View/i }));

      const modal = screen.getByRole('dialog', { name: 'Select Track & Session' });
      expect(within(modal).getByText('Recorded Sessions')).toBeInTheDocument();
      expect(within(modal).getAllByText('Spa-Francorchamps').length).toBeGreaterThan(0);
      expect(within(modal).getAllByText('Monza').length).toBeGreaterThan(0);

      fireEvent.click(within(modal).getByTitle('Close modal'));
      expect(screen.queryByRole('dialog', { name: 'Select Track & Session' })).not.toBeInTheDocument();
    });

    it('renders loading and error states and retries the history query', () => {
      const refetch = vi.fn();
      queries.useHistoryQuery.mockReturnValue({
        data: [],
        isLoading: true,
        isError: false,
        error: null,
        refetch,
        isFetching: false,
      });

      const { unmount } = renderSidebar();
      expect(screen.getByText('Loading history tree...')).toBeInTheDocument();
      unmount();

      queries.useHistoryQuery.mockReturnValue({
        data: [],
        isLoading: false,
        isError: true,
        error: new Error('Backend unavailable'),
        refetch,
        isFetching: false,
      });

      renderSidebar();
      expect(screen.getByText('Failed to load history')).toBeInTheDocument();
      expect(screen.getByText('Backend unavailable')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Retry Connection/i }));
      expect(refetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('rail navigation actions', () => {
    it('navigates between routes and toggles the drawer on history', () => {
      renderSidebar();

      fireEvent.click(screen.getByTitle('Live Telemetry'));
      expect(navigate).toHaveBeenLastCalledWith('/live');

      fireEvent.click(screen.getByTitle('Circuit Gallery'));
      expect(navigate).toHaveBeenLastCalledWith('/tracks');

      fireEvent.click(screen.getByTitle('System & Parameters'));
      expect(navigate).toHaveBeenLastCalledWith('/system');

      fireEvent.click(screen.getByTitle('History'));
      expect(navigate).toHaveBeenLastCalledWith('/history');

      expect(useAppStore.getState().isSidebarOpen).toBe(false);
      fireEvent.click(screen.getByTitle('Expand Side Menu'));
      expect(useAppStore.getState().isSidebarOpen).toBe(true);
      expect(screen.getByTitle('Collapse Side Menu')).toBeInTheDocument();

      fireEvent.click(screen.getByTitle('Collapse Side Menu'));
      expect(useAppStore.getState().isSidebarOpen).toBe(false);
    });

    it('opens the history drawer when toggling from a route without drawer content', () => {
      useLocation.mockReturnValue({ pathname: '/tracks' });
      useAppStore.setState({ isSidebarOpen: true });

      renderSidebar();

      expect(screen.getByTitle('Expand Side Menu')).toBeInTheDocument();
      expect(screen.queryByText('Open Table View')).not.toBeInTheDocument();
      expect(screen.queryByText('Session & Lap Selection')).not.toBeInTheDocument();

      fireEvent.click(screen.getByTitle('Expand Side Menu'));

      expect(navigate).toHaveBeenCalledWith('/history');
      expect(useAppStore.getState().isSidebarOpen).toBe(true);
    });
  });

  describe('live and system routes', () => {
    it('renders the live stream panel and live drawer heading on /live', () => {
      useLocation.mockReturnValue({ pathname: '/live' });

      renderSidebar();

      expect(screen.getByRole('dialog', { name: 'Live Telemetry' })).toBeInTheDocument();
      expect(screen.getByText('Real-time Stream & Diagnostics')).toBeInTheDocument();
      expect(screen.getByText('Live Stream')).toBeInTheDocument();
      expect(screen.getByText('OFFLINE')).toBeInTheDocument();
      expect(screen.getByText('Collector Status')).toBeInTheDocument();
      expect(screen.getByText('Delta Reference')).toBeInTheDocument();
      expect(screen.getByText('Standings Columns')).toBeInTheDocument();
      expect(screen.queryByText('Open Table View')).not.toBeInTheDocument();
    });

    it('renders the system panel on /system and opens the login modal', () => {
      useLocation.mockReturnValue({ pathname: '/system' });

      renderSidebar();

      expect(screen.getByRole('dialog', { name: 'System Settings' })).toBeInTheDocument();
      expect(screen.getByText('Hardware & Preferences')).toBeInTheDocument();
      expect(screen.getByText('System Parameters')).toBeInTheDocument();
      expect(screen.getByText('Access Control (RBAC)')).toBeInTheDocument();
      expect(screen.getByText('Guest (Read-Only)')).toBeInTheDocument();
      expect(screen.getByText('Storage Metrics')).toBeInTheDocument();
      expect(screen.getByText('Server Infrastructure')).toBeInTheDocument();
      expect(screen.getByText('Last Session Upload')).toBeInTheDocument();
      expect(screen.getByText('24 laps')).toBeInTheDocument();

      expect(screen.queryByRole('dialog', { name: 'Login' })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Sign In as Admin/i }));
      expect(screen.getByRole('dialog', { name: 'Login' })).toBeInTheDocument();
    });

    it('does not render history, live or system panels on the tracks route', () => {
      useLocation.mockReturnValue({ pathname: '/tracks' });

      renderSidebar();

      expect(screen.queryByText('Open Table View')).not.toBeInTheDocument();
      expect(screen.queryByText('Live Stream')).not.toBeInTheDocument();
      expect(screen.queryByText('System Parameters')).not.toBeInTheDocument();
      expect(screen.getByTitle('Circuit Gallery')).toBeInTheDocument();
    });
  });
});
