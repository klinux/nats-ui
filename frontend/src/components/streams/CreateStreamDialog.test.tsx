import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { CreateStreamDialog } from './CreateStreamDialog';

async function choose(user: ReturnType<typeof userEvent.setup>, label: string, option: string) {
  await user.click(screen.getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('CreateStreamDialog', () => {
  // The selects were wired with react-hook-form's register(), which Radix
  // Select never calls, so every stream was created as limits/file whatever
  // the user picked.
  it('submits the retention and storage the user picked', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<CreateStreamDialog open onOpenChange={() => {}} onSubmit={onSubmit} />);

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
    render(<CreateStreamDialog open onOpenChange={() => {}} onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText('Stream Name'), 'COPY');
    await user.type(screen.getByLabelText(/Subjects/), 'copy.>');
    await user.click(screen.getByRole('tab', { name: /Mirror/ }));
    await user.type(screen.getByLabelText('Mirror (optional)'), 'ORDERS');
    await user.click(screen.getByRole('button', { name: 'Create Stream' }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(await screen.findByText(/mirror cannot have subjects/i)).toBeInTheDocument();
  });
});
