import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ToastProvider } from '@0resuto/ui-kit';
import { AiAnalysisCard } from './AiAnalysisCard';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';
import { useAnalyzeLapMutation } from '../api/queries';

vi.mock('../api/queries', () => ({
  useAnalyzeLapMutation: vi.fn(),
}));

const selectedLap = {
  id: 7,
  lap_number: 3,
  lap_time: 91.456,
};

const analysisResult = {
  model_name: 'gemini-2.5-pro',
  overall_score: 87.6,
  summary: 'Strong braking stability with room to improve mid-corner speed.',
  critical_mistakes: [
    { corner: 'Turn 7', description: 'Late brake release', time_loss: 0.25 },
  ],
  corner_analyses: [
    {
      name: 'Turn 1',
      time_loss: 0.12,
      brake_delta_m: 5,
      apex_speed_delta: -3,
      advice: 'Brake earlier and trail the brake smoothly.',
    },
    {
      name: 'Turn 4',
      time_loss: -0.02,
      brake_delta_m: -2,
      apex_speed_delta: 4,
      advice: 'Good apex speed, carry the momentum on exit.',
    },
  ],
};

let mutateAsync;

const renderCard = (props = {}) => render(
  <ToastProvider>
    <AiAnalysisCard selectedLap={selectedLap} onOpenLogin={vi.fn()} {...props} />
  </ToastProvider>
);

const loginAsAdmin = () => {
  useAuthStore.setState({
    token: 'admin-token',
    user: { username: 'coach', role: 'admin' },
    isAuthenticated: true,
    isAdmin: true,
  });
};

describe('AiAnalysisCard', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    useAuthStore.getState().logout();
    useAppStore.setState(useAppStore.getInitialState(), true);
    mutateAsync = vi.fn();
    useAnalyzeLapMutation.mockReturnValue({ mutateAsync, isPending: false });
  });

  it('shows the locked state for non-admins and triggers onOpenLogin', () => {
    const onOpenLogin = vi.fn();
    renderCard({ onOpenLogin });

    expect(screen.getByText('AI Telemetry Coach')).toBeInTheDocument();
    expect(screen.getByText('Admin Only')).toBeInTheDocument();
    expect(screen.getByText(/AI telemetry insights and coaching are available for administrators/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Analyze Lap/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sign in as Admin' }));
    expect(onOpenLogin).toHaveBeenCalledTimes(1);
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('hides the sign in button for non-admins when no onOpenLogin handler is provided', () => {
    renderCard({ onOpenLogin: undefined });

    expect(screen.getByText('Admin Only')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign in as Admin' })).not.toBeInTheDocument();
  });

  it('shows an enabled analyze button for admins with a selected lap', () => {
    loginAsAdmin();
    renderCard();

    expect(screen.getByText('AI Active')).toBeInTheDocument();
    const analyzeButton = screen.getByRole('button', { name: 'Analyze Lap #3 (91.46s)' });
    expect(analyzeButton).toBeEnabled();
    expect(screen.getByText(/Automated telemetry comparison/i)).toBeInTheDocument();
  });

  it('disables the analyze button when no lap is selected', () => {
    loginAsAdmin();
    renderCard({ selectedLap: null });

    const analyzeButton = screen.getByRole('button', { name: 'Select Lap to Analyze' });
    expect(analyzeButton).toBeDisabled();

    fireEvent.click(analyzeButton);
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('shows progress state while the mutation is pending', () => {
    loginAsAdmin();
    useAnalyzeLapMutation.mockReturnValue({ mutateAsync, isPending: true });
    renderCard();

    expect(screen.getByRole('button', { name: /Analyze Lap #3/ })).toBeDisabled();
    expect(screen.getByText(/Extracting physics & synthesizing engineer coaching/i)).toBeInTheDocument();
  });

  it('calls the analyze mutation and renders returned insights', async () => {
    loginAsAdmin();
    useAppStore.getState().setReferenceLapId(42);
    mutateAsync.mockResolvedValue(analysisResult);

    renderCard();

    fireEvent.click(screen.getByRole('button', { name: 'Analyze Lap #3 (91.46s)' }));

    await waitFor(() => {
      expect(mutateAsync).toHaveBeenCalledWith({ lapId: 7, referenceLapId: 42 });
    });

    expect(await screen.findByText(analysisResult.summary)).toBeInTheDocument();
    expect(screen.getByText('88/100')).toBeInTheDocument();
    expect(screen.getByText('gemini-2.5-pro')).toBeInTheDocument();
    expect(screen.queryByText('AI Active')).not.toBeInTheDocument();
    expect(screen.getByText('Priority Focus Areas')).toBeInTheDocument();
    expect(screen.getByText('Turn 7')).toBeInTheDocument();
    expect(screen.getByText('Late brake release')).toBeInTheDocument();
    expect(screen.getByText('+0.25s')).toBeInTheDocument();
    expect(screen.getByText('Corner Analysis (2)')).toBeInTheDocument();
    expect(screen.getByText('Turn 1')).toBeInTheDocument();
    expect(screen.getByText('Turn 4')).toBeInTheDocument();
    expect(screen.queryByText('Brake earlier and trail the brake smoothly.')).not.toBeInTheDocument();

    // Success toast from ToastProvider
    expect(await screen.findByText('AI Analysis Completed')).toBeInTheDocument();
    expect(screen.getByText('Generated insights for Lap #3')).toBeInTheDocument();
  });

  it('passes a null reference lap to the mutation when none is selected', async () => {
    loginAsAdmin();
    mutateAsync.mockResolvedValue(analysisResult);

    renderCard();

    fireEvent.click(screen.getByRole('button', { name: 'Analyze Lap #3 (91.46s)' }));

    await waitFor(() => {
      expect(mutateAsync).toHaveBeenCalledWith({ lapId: 7, referenceLapId: null });
    });
  });

  it('expands and collapses a corner to reveal advice and telemetry deltas', async () => {
    loginAsAdmin();
    mutateAsync.mockResolvedValue(analysisResult);

    renderCard();

    fireEvent.click(screen.getByRole('button', { name: 'Analyze Lap #3 (91.46s)' }));
    await screen.findByText('Corner Analysis (2)');

    const adviceTurn1 = 'Brake earlier and trail the brake smoothly.';
    expect(screen.queryByText(adviceTurn1)).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Turn 1'));

    expect(screen.getByText(adviceTurn1)).toBeInTheDocument();
    expect(screen.getByText('+5m late')).toBeInTheDocument();
    expect(screen.getByText('-3 km/h')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Turn 1'));
    expect(screen.queryByText(adviceTurn1)).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Turn 4'));

    expect(screen.getByText('Good apex speed, carry the momentum on exit.')).toBeInTheDocument();
    expect(screen.getByText('2m early')).toBeInTheDocument();
    expect(screen.getByText('+4 km/h')).toBeInTheDocument();
  });

  it('shows an error message when the analysis mutation fails', async () => {
    loginAsAdmin();
    mutateAsync.mockRejectedValue(new Error('AI backend is offline'));

    renderCard();

    fireEvent.click(screen.getByRole('button', { name: 'Analyze Lap #3 (91.46s)' }));

    expect(await screen.findByText('AI Analysis Failed')).toBeInTheDocument();
    expect(screen.getByText('AI backend is offline')).toBeInTheDocument();
    expect(screen.queryByText('Corner Analysis (2)')).not.toBeInTheDocument();
  });

  it('falls back to a default error message when the failure has no message', async () => {
    loginAsAdmin();
    mutateAsync.mockRejectedValue(new Error());

    renderCard();

    fireEvent.click(screen.getByRole('button', { name: 'Analyze Lap #3 (91.46s)' }));

    expect(await screen.findByText('AI Analysis Failed')).toBeInTheDocument();
    expect(screen.getByText('Could not complete telemetry analysis')).toBeInTheDocument();
  });
});
