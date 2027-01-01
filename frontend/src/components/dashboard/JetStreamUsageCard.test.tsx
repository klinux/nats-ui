import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';

import { JetStreamUsageCard } from './JetStreamUsageCard';
import { summarizeJetStream } from '../../lib/jetstream-usage';

const summary = summarizeJetStream({
  memory: 1024,
  storage: 95 * 1024,
  streams: 4,
  consumers: 9,
  messages: 120_000,
  api: { total: 500, errors: 3 },
  config: { max_memory: 4096, max_storage: 100 * 1024 },
});

describe('JetStreamUsageCard', () => {
  it('shows usage as meters that assistive tech can read', () => {
    render(<JetStreamUsageCard summary={summary} />);
    const [memory, storage] = screen.getAllByRole('meter');
    expect(memory).toHaveAttribute('aria-valuenow', '25');
    expect(memory).toHaveAccessibleName('Memory: 25% of 4 KB used');
    expect(storage).toHaveAttribute('aria-valuenow', '95');
  });

  it('colours a nearly full store as critical', () => {
    const { container } = render(<JetStreamUsageCard summary={summary} />);
    expect(container.querySelector('[role="meter"] .bg-state-crit')).toBeInTheDocument();
  });

  it('lists the asset counts and API errors', () => {
    render(<JetStreamUsageCard summary={summary} />);
    expect(screen.getByText('120,000')).toBeInTheDocument();
    expect(screen.getByText('3 / 500')).toBeInTheDocument();
  });

  it('says so when JetStream is disabled rather than drawing empty meters', () => {
    render(<JetStreamUsageCard summary={summarizeJetStream({ memory: 0 })} />);
    expect(screen.getByText(/not enabled/i)).toBeInTheDocument();
    expect(screen.queryByRole('meter')).toBeNull();
  });

  it('shows an unknown limit instead of a fake percentage', () => {
    render(<JetStreamUsageCard summary={summarizeJetStream({ memory: 2048, config: { max_memory: 0, max_storage: 0 } })} />);
    expect(screen.getAllByText(/no limit/i).length).toBeGreaterThan(0);
  });

  it('says the data is unavailable instead of loading forever', () => {
    render(<JetStreamUsageCard summary={null} unavailable />);
    expect(screen.getByText(/unavailable/i)).toBeInTheDocument();
    expect(screen.queryByText(/loading/i)).toBeNull();
  });
});
