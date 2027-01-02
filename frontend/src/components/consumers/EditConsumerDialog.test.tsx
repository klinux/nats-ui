import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { EditConsumerDialog } from './EditConsumerDialog';
import { getConsumer, type ConsumerInfo } from '../../services/api-client';
import { updateConsumer } from '../../services/api-edit';
import { ApiError } from '../../services/api-error';

vi.mock('../../services/api-client', () => ({ getConsumer: vi.fn() }));
vi.mock('../../services/api-edit', () => ({ updateConsumer: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const BILLING = {
  stream_name: 'ORDERS', name: 'billing',
  config: {
    description: 'bills', filter_subject: 'orders.paid', max_deliver: 5, max_ack_pending: 1000,
    ack_wait: 30_000_000_000, ack_policy: 'explicit', deliver_policy: 'new',
  },
} as unknown as ConsumerInfo;

const TARGET = { stream: 'ORDERS', name: 'billing' };

function open(onSaved = vi.fn()) {
  render(<EditConsumerDialog open target={TARGET} onOpenChange={() => {}} onSaved={onSaved} />);
  return onSaved;
}

describe('EditConsumerDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getConsumer).mockResolvedValue(BILLING);
    vi.mocked(updateConsumer).mockResolvedValue({});
  });

  it('opens prefilled from the live consumer and names what cannot change', async () => {
    open();

    expect(await screen.findByDisplayValue('orders.paid')).toBeInTheDocument();
    expect(getConsumer).toHaveBeenCalledWith('ORDERS', 'billing');
    expect(screen.getByLabelText('Description')).toHaveValue('bills');
    expect(screen.getByLabelText(/Max Deliver/)).toHaveValue(5);
    expect(screen.getByLabelText(/Ack Wait/)).toHaveValue(30);
    expect(screen.getByText('explicit')).toBeInTheDocument();
    expect(screen.getByText('new')).toBeInTheDocument();
  });

  it('saves a description without changing multiple read-only filters', async () => {
    vi.mocked(getConsumer).mockResolvedValue({
      ...BILLING,
      config: { description: 'bills', filter_subjects: ['orders.paid', 'orders.refunded'] },
    });
    const user = userEvent.setup();
    const onSaved = open();
    const filter = await screen.findByLabelText(/Filter Subject/);
    expect(filter).toHaveAttribute('readonly');
    expect(filter).toHaveValue('orders.paid, orders.refunded');
    await user.type(screen.getByLabelText('Description'), '!');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(updateConsumer).toHaveBeenCalledWith('ORDERS', 'billing', { description: 'bills!' });
  });

  it('saves only the settings that changed', async () => {
    const user = userEvent.setup();
    const onSaved = open();
    const maxDeliver = await screen.findByLabelText(/Max Deliver/);

    await user.clear(maxDeliver);
    await user.type(maxDeliver, '10');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(updateConsumer).toHaveBeenCalledWith('ORDERS', 'billing', { maxDeliver: 10 });
  });

  it('puts a refusal the server pins on a field next to it', async () => {
    const user = userEvent.setup();
    vi.mocked(updateConsumer).mockRejectedValue(new ApiError('filter subject is not a valid subset', 400, 'filterSubject'));
    const onSaved = open();
    const filter = await screen.findByLabelText(/Filter Subject/);

    await user.clear(filter);
    await user.type(filter, 'payments.>');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText(/not a valid subset/)).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('shows any other failure as a toast with the server message', async () => {
    const user = userEvent.setup();
    vi.mocked(updateConsumer).mockRejectedValue(new ApiError('nats: timeout', 500));
    open();
    const description = await screen.findByLabelText('Description');

    await user.type(description, '!');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('nats: timeout')));
  });

  it('rejects a value JetStream would refuse before sending it', async () => {
    const user = userEvent.setup();
    open();
    const ackWait = await screen.findByLabelText(/Ack Wait/);

    await user.clear(ackWait);
    await user.type(ackWait, '0');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText(/at least 1 second/)).toBeInTheDocument();
    expect(updateConsumer).not.toHaveBeenCalled();
  });
});
