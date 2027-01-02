import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { StatusCell } from './ConsumerTable';
import type { Consumer } from './ConsumerDetail';

const base = { paused: false, isActive: false } as Consumer;

describe('consumer status', () => {
  it('calls a pull consumer nobody is pulling from idle, not stopped', () => {
    const { container } = render(<StatusCell consumer={base} activityColor="bg-state-ok" />);
    expect(screen.getByText('Idle')).toBeInTheDocument();
    expect(container.querySelector('.bg-state-crit')).toBeNull();
  });

  it('shows active and paused consumers as such', () => {
    render(<StatusCell consumer={{ ...base, isActive: true }} activityColor="bg-state-ok" />);
    expect(screen.getByText('Active')).toBeInTheDocument();
    render(<StatusCell consumer={{ ...base, paused: true }} activityColor="bg-state-ok" />);
    expect(screen.getByText('Paused')).toBeInTheDocument();
  });
});
