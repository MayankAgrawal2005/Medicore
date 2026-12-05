import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import LoginPage from '../src/app/login/page';
import RegisterPage from '../src/app/register/page';
import {
  AccessDeniedCard,
  EmptyState,
  ErrorBanner,
  formatMinorCurrency,
  LoadingSkeleton,
  StatusBadge
} from '../src/components/UiPrimitives';

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe('Assessment 01 – Frontend Component Tests', () => {
  it('validates login form inputs before submission', async () => {
    renderWithQuery(<LoginPage />);
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() => {
      expect(screen.getByText(/valid email address/i)).toBeInTheDocument();
      expect(screen.getByText(/password is required/i)).toBeInTheDocument();
    });
  });

  it('validates registration form password mismatch and educational acknowledgement', async () => {
    renderWithQuery(<RegisterPage />);
    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Test' } });
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'User' } });
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'test@patient.example' } });
    fireEvent.change(screen.getByLabelText(/date of birth/i), { target: { value: '1990-01-01' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'StrongPassword123!' } });
    fireEvent.change(screen.getByLabelText(/confirm password/i), { target: { value: 'DifferentPassword123!' } });

    fireEvent.click(screen.getByRole('button', { name: /register synthetic patient/i }));
    await waitFor(() => {
      expect(screen.getByText(/acknowledge synthetic educational simulation/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /register synthetic patient/i }));
    await waitFor(() => {
      expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument();
    });
  });

  it('renders loading, empty, error, access-denied states and formats minor currency', () => {
    const onRetry = vi.fn();
    render(
      <div>
        <LoadingSkeleton rows={2} />
        <EmptyState title="No items" description="Nothing here" />
        <ErrorBanner message="Network error" onRetry={onRetry} />
        <AccessDeniedCard />
        <StatusBadge status="CHECKED_IN" />
      </div>
    );

    expect(screen.getByRole('status', { name: /loading/i })).toBeInTheDocument();
    expect(screen.getByText('No items')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Network error');
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Access Denied')).toBeInTheDocument();
    expect(screen.getByText('CHECKED IN')).toBeInTheDocument();
    expect(formatMinorCurrency(150000, 'INR')).toBe('INR 1500.00');
  });
});
