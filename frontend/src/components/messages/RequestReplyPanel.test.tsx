import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RequestReplyPanel } from './RequestReplyPanel';

const requestReply = vi.fn();
vi.mock('../../services/api-client', () => ({
  requestReply: (...args: unknown[]) => requestReply(...args),
}));

async function submitWithTimeout(value: string) {
  render(<RequestReplyPanel topic="svc.echo" isExpanded onToggle={() => {}} />);
  const input = screen.getByLabelText('Timeout (ms)');
  await userEvent.clear(input);
  await userEvent.type(input, value);
  await userEvent.click(screen.getByRole('button', { name: /send request/i }));
  return input;
}

describe('RequestReplyPanel timeout', () => {
  it('says why a timeout above 30 seconds is refused', async () => {
    const input = await submitWithTimeout('60000');
    expect(await screen.findByText('Timeout must be at most 30000 ms')).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(requestReply).not.toHaveBeenCalled();
  });

  it('says why a timeout below 100 ms is refused', async () => {
    await submitWithTimeout('10');
    expect(await screen.findByText('Timeout must be at least 100 ms')).toBeInTheDocument();
  });
});
