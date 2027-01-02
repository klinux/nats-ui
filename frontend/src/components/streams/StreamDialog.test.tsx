import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { StreamDialog } from './StreamDialog';
import type { StreamInfo } from './types';
import { ApiError } from '../../services/api-error';
import { toast } from 'sonner';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const ORDERS: StreamInfo = {
  name: 'ORDERS', subjects: ['orders.>'], description: '', retention: 'limits', storage: 'file',
  messages: 0, bytes: 0, maxMsgs: 10, maxBytes: 20, maxAge: 3600, replicas: 1,
  created: new Date(0), consumers: 0, sealed: false,
};

async function choose(user: ReturnType<typeof userEvent.setup>, label: string, option: string) {
  await user.click(screen.getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('StreamDialog, creating', () => {
  // The selects were wired with react-hook-form's register(), which Radix
  // Select never calls, so every stream was created as limits/file whatever
  // the user picked.
  it('submits the retention and storage the user picked', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<StreamDialog open onOpenChange={() => {}} onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText('Stream Name'), 'WORK');
    await user.type(screen.getByLabelText(/Subjects/), 'work.>');
    await choose(user, 'Retention Policy', 'Interest');
    await choose(user, 'Storage Type', 'Memory');
    await user.click(screen.getByRole('button', { name: 'Create Stream' }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ retention: 'interest', storage: 'memory' });
  });

  it('shows what is wrong when a mirror is given subjects', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<StreamDialog open onOpenChange={() => {}} onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText('Stream Name'), 'COPY');
    await user.type(screen.getByLabelText(/Subjects/), 'copy.>');
    await user.click(screen.getByRole('tab', { name: /Mirror/ }));
    await user.type(screen.getByLabelText('Mirror (optional)'), 'ORDERS');
    await user.click(screen.getByRole('button', { name: 'Create Stream' }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(await screen.findByText(/mirror cannot have subjects/i)).toBeInTheDocument();
  });
});

describe('StreamDialog, editing', () => {
  const edit = (onSubmit: (d: unknown) => Promise<void>, stream: StreamInfo = ORDERS) =>
    render(<StreamDialog open stream={stream} onOpenChange={() => {}} onSubmit={onSubmit} />);

  it('opens prefilled, with the settings JetStream will not change locked', async () => {
    const user = userEvent.setup();
    edit(vi.fn());

    expect(screen.getByRole('heading', { name: /Edit stream ORDERS/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Stream Name')).toHaveValue('ORDERS');
    expect(screen.getByLabelText('Stream Name')).toHaveAttribute('readonly');
    expect(screen.getByLabelText(/Subjects/)).toHaveValue('orders.>');
    expect(screen.getByRole('combobox', { name: 'Storage Type' })).toBeDisabled();

    await user.click(screen.getByRole('combobox', { name: 'Retention Policy' }));
    expect(screen.queryByRole('option', { name: 'Work Queue' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Interest' })).toBeInTheDocument();
  });

  it('locks the subjects and sources of a mirror', async () => {
    const user = userEvent.setup();
    edit(vi.fn(), { ...ORDERS, subjects: [], mirror: 'UPSTREAM' });

    expect(screen.getByLabelText(/Subjects/)).toHaveAttribute('readonly');
    await user.click(screen.getByRole('tab', { name: /Mirror/ }));
    expect(screen.getByLabelText('Mirror (optional)')).toHaveValue('UPSTREAM');
    expect(screen.getByLabelText('Mirror (optional)')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('Sources (optional)')).toHaveAttribute('readonly');
  });

  it('submits the edited settings', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    edit(onSubmit);

    await user.click(screen.getByRole('tab', { name: /Limits/ }));
    await user.clear(screen.getByLabelText(/Max Age/));
    await user.type(screen.getByLabelText(/Max Age/), '60');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ name: 'ORDERS', maxAge: 60, storage: 'file' });
  });

  it('puts a refusal the server pins on a field next to it, on its tab', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValue(new ApiError('replicas > 1 not supported in non-clustered mode', 400, 'replicas'));
    edit(onSubmit);

    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText(/not supported in non-clustered mode/)).toBeVisible();
    expect(screen.getByRole('tab', { name: /Limits/ })).toHaveAttribute('aria-selected', 'true');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('shows any other failure as a toast with the server message', async () => {
    const user = userEvent.setup();
    edit(vi.fn().mockRejectedValue(new ApiError('nats: timeout', 500)));

    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('nats: timeout')));
  });

  it('saves a stream with unlimited limits, keeping them unlimited', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    edit(onSubmit, { ...ORDERS, maxMsgs: -1, maxBytes: -1, maxAge: 0 });

    await user.type(screen.getByLabelText(/Description/), 'all orders');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ maxMsgs: -1, maxBytes: -1, maxAge: 0, description: 'all orders' });
  });

  it('labels the limits with their unlimited value', async () => {
    const user = userEvent.setup();
    edit(vi.fn());
    await user.click(screen.getByRole('tab', { name: /Limits/ }));

    expect(screen.getByLabelText(/Max Messages \(-1 = unlimited\)/)).toHaveValue(10);
    expect(screen.getByLabelText(/Max Bytes \(-1 = unlimited\)/)).toHaveValue(20);
  });

  // The Save click looked like it did nothing: the broken rule was on a tab
  // that was not showing.
  it('shows a rule broken on another tab instead of doing nothing', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    edit(onSubmit);

    await user.click(screen.getByRole('tab', { name: /Limits/ }));
    await user.clear(screen.getByLabelText(/Max Messages/));
    await user.type(screen.getByLabelText(/Max Messages/), '-5');
    await user.click(screen.getByRole('tab', { name: 'Basic' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText(/-1 \(unlimited\) or more/)).toBeVisible();
    expect(screen.getByRole('tab', { name: /Limits/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent(/Limits & Storage/);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('StreamDialog, creating with unlimited limits', () => {
  it('accepts -1 for max messages and max bytes', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<StreamDialog open onOpenChange={() => {}} onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText('Stream Name'), 'LOGS');
    await user.type(screen.getByLabelText(/Subjects/), 'logs.>');
    await user.click(screen.getByRole('tab', { name: /Limits/ }));
    for (const label of [/Max Messages/, /Max Bytes/]) {
      await user.clear(screen.getByLabelText(label));
      await user.type(screen.getByLabelText(label), '-1');
    }
    await user.click(screen.getByRole('button', { name: 'Create Stream' }));

    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ maxMsgs: -1, maxBytes: -1 });
  });
});
