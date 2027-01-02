import { useNatsStore } from '@/stores/nats-store';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';

import { ConsumerTable, StatusCell } from './ConsumerTable';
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

describe('consumer actions', () => {
  const consumer = {
    ...base, name: 'billing', stream: 'ORDERS', subject: '', pending: 0, delivered: 0, redelivered: 0,
    lastActivity: new Date(0),
  } as Consumer;

  afterEach(() => useNatsStore.setState({ role: null }));

  it('keeps details but hides the edit and delete menu from viewers', () => {
    useNatsStore.setState({ role: 'viewer' });
    render(
      <ConsumerTable consumers={[consumer]} loading={false} onSelect={vi.fn()} onDelete={vi.fn()} onEdit={vi.fn()}
        getActivityStatus={() => ({ status: 'idle', color: 'bg-state-ok' })} />,
    );
    expect(screen.getByRole('button', { name: 'Details of billing' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More actions for billing' })).toBeNull();
  });

  it('offers to edit a consumer from its actions menu', async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    render(
      <ConsumerTable consumers={[consumer]} loading={false} onSelect={vi.fn()} onDelete={vi.fn()} onEdit={onEdit}
        getActivityStatus={() => ({ status: 'idle', color: 'bg-state-ok' })} />,
    );

    await user.click(screen.getByRole('button', { name: 'More actions for billing' }));
    await user.click(await screen.findByRole('menuitem', { name: /Edit consumer/ }));

    expect(onEdit).toHaveBeenCalledWith({ stream: 'ORDERS', name: 'billing' });
  });
});
