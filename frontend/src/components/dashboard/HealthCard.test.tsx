import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';

import { HealthCard } from './HealthCard';

describe('HealthCard', () => {
  it('shows a healthy server quietly', () => {
    render(<HealthCard health={{ level: 'ok', label: 'Healthy' }} jetStreamEnabled slowConsumers={0} />);
    expect(screen.getByText('Healthy')).toBeInTheDocument();
    expect(screen.getByText('Enabled')).toBeInTheDocument();
  });

  it('puts the reason for an unhealthy server in front of the reader', () => {
    render(<HealthCard health={{ level: 'crit', label: 'Unhealthy', detail: 'stream ORDERS is not current' }} jetStreamEnabled slowConsumers={0} />);
    expect(screen.getByRole('status')).toHaveTextContent('Unhealthy');
    expect(screen.getByText('stream ORDERS is not current')).toBeInTheDocument();
  });

  it('flags slow consumers, and says the count is cumulative', () => {
    render(<HealthCard health={{ level: 'ok', label: 'Healthy' }} jetStreamEnabled={false} slowConsumers={12} />);
    expect(screen.getByText('12')).toHaveClass('text-state-warn');
    expect(screen.getByText(/since server start/i)).toBeInTheDocument();
    expect(screen.getByText('Disabled')).toBeInTheDocument();
  });

  it('waits for the first answer instead of guessing', () => {
    render(<HealthCard health={null} jetStreamEnabled={false} slowConsumers={0} />);
    expect(screen.getByText(/checking/i)).toBeInTheDocument();
  });

  it('does not claim JetStream is off, or that nothing is slow, when it cannot know', () => {
    render(<HealthCard health={{ level: 'crit', label: 'Unreachable', detail: 'connection refused' }} jetStreamEnabled={null} slowConsumers={null} />);
    expect(screen.getByText('Unknown')).toBeInTheDocument();
    expect(screen.queryByText('Disabled')).toBeNull();
    expect(screen.getByText('—')).toBeInTheDocument();
  });
});
