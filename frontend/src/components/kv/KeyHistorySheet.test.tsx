import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { KeyHistorySheet } from './KeyHistorySheet';
import type { KVEntry } from './types';

const fetchKVHistory = vi.fn();
vi.mock('../../services/kv-history', () => ({
  fetchKVHistory: (...args: unknown[]) => fetchKVHistory(...args),
}));

const entry: KVEntry = {
  key: 'flag', value: '{"mode":"on","ttl":5}', revision: 4,
  created: new Date(), updated: new Date(), bucket: 'config',
};

const history = [
  { value: '{"mode":"on","ttl":5}', revision: 4, operation: 'PUT', created: '2027-01-01T10:04:00Z' },
  { value: '', revision: 3, operation: 'DEL', created: '2027-01-01T10:03:00Z' },
  { value: '{"mode":"off","ttl":5}', revision: 2, operation: 'PUT', created: '2027-01-01T10:02:00Z' },
];

describe('KeyHistorySheet', () => {
  beforeEach(() => {
    fetchKVHistory.mockReset().mockResolvedValue(history);
  });

  it('lists every revision, newest first, marking the current one', async () => {
    render(<KeyHistorySheet entry={entry} onClose={() => {}} onRestore={vi.fn()} />);
    const items = await screen.findAllByRole('listitem');
    expect(fetchKVHistory).toHaveBeenCalledWith('config', 'flag');
    expect(items.map((li) => within(li).getByText(/^v\d+$/).textContent)).toEqual(['v4', 'v3', 'v2']);
    expect(within(items[0]).getByText('Current')).toBeInTheDocument();
    expect(within(items[1]).getByText('Deleted')).toBeInTheDocument();
  });

  it('shows what an older revision changes against the current value', async () => {
    render(<KeyHistorySheet entry={entry} onClose={() => {}} onRestore={vi.fn()} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Compare v2 with current' }));
    const diff = screen.getByRole('region', { name: 'Changes from v2 to current' });
    expect(within(diff).getByText('"mode": "off",')).toHaveAttribute('data-kind', 'del');
    expect(within(diff).getByText('"mode": "on",')).toHaveAttribute('data-kind', 'add');
  });

  it('restores an older value only after confirmation', async () => {
    const onRestore = vi.fn().mockResolvedValue(undefined);
    render(<KeyHistorySheet entry={entry} onClose={() => {}} onRestore={onRestore} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Restore v2' }));
    expect(onRestore).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Restore this value' }));
    await waitFor(() => expect(onRestore).toHaveBeenCalledWith(entry, '{"mode":"off","ttl":5}'));
    await waitFor(() => expect(fetchKVHistory).toHaveBeenCalledTimes(2));
  });

  it('offers no restore for the current value or a delete marker', async () => {
    render(<KeyHistorySheet entry={entry} onClose={() => {}} onRestore={vi.fn()} />);
    await screen.findAllByRole('listitem');
    expect(screen.queryByRole('button', { name: 'Restore v4' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Restore v3' })).toBeNull();
  });

  it('says so when the history cannot be loaded', async () => {
    fetchKVHistory.mockRejectedValue(new Error('bucket not found'));
    render(<KeyHistorySheet entry={entry} onClose={() => {}} onRestore={vi.fn()} />);
    expect(await screen.findByText(/bucket not found/)).toBeInTheDocument();
  });
});

describe('KeyHistorySheet restore failure', () => {
  it('keeps the dialog open and says why when the restore fails', async () => {
    fetchKVHistory.mockReset().mockResolvedValue(history);
    const onRestore = vi.fn().mockRejectedValue(new Error('bucket is sealed'));
    render(<KeyHistorySheet entry={entry} onClose={() => {}} onRestore={onRestore} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Restore v2' }));
    await userEvent.click(screen.getByRole('button', { name: 'Restore this value' }));
    expect(await screen.findByText(/bucket is sealed/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restore this value' })).toBeEnabled();
  });
});
