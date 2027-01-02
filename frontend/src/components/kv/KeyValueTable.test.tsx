import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useNatsStore } from '@/stores/nats-store';
import { KeyValueTable } from './KeyValueTable';
import type { KVEntry } from './types';

const fetchKVHistory = vi.fn().mockResolvedValue([]);
vi.mock('../../services/kv-history', () => ({
  fetchKVHistory: (...args: unknown[]) => fetchKVHistory(...args),
}));

const entry: KVEntry = {
  key: 'flag', value: 'on', revision: 2, created: new Date(), updated: new Date(), bucket: 'config',
};

describe('KeyValueTable history', () => {
  afterEach(() => useNatsStore.setState({ role: null }));

  it('lets viewers compare revisions without offering any write actions', async () => {
    useNatsStore.setState({ role: 'viewer' });
    fetchKVHistory.mockResolvedValueOnce([
      { operation: 'PUT', value: 'on', revision: 2, created: '2027-01-01T12:00:00Z' },
      { operation: 'PUT', value: 'off', revision: 1, created: '2027-01-01T10:00:00Z' },
    ]);
    render(
      <KeyValueTable
        entries={[entry]} filteredEntries={[entry]} buckets={['config']} loading={false}
        searchTerm="" selectedBucket="all" onSearchChange={() => {}} onBucketFilterChange={() => {}}
        onEdit={vi.fn()} onDelete={vi.fn()} onRestore={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Edit flag' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'More actions for flag' }));
    const history = await screen.findByRole('menuitem', { name: /History/ });
    expect(screen.queryByRole('menuitem', { name: /Delete/ })).toBeNull();
    await userEvent.click(history);
    await userEvent.click(await screen.findByRole('button', { name: 'Compare v1 with current' }));
    expect(screen.getByRole('region', { name: 'Changes from v1 to current' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Restore/ })).toBeNull();
  });

  it('opens the history of a key from its menu', async () => {
    render(
      <KeyValueTable
        entries={[entry]} filteredEntries={[entry]} buckets={['config']} loading={false}
        searchTerm="" selectedBucket="all" onSearchChange={() => {}} onBucketFilterChange={() => {}}
        onEdit={() => {}} onDelete={vi.fn()} onRestore={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'More actions for flag' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /History/ }));
    expect(await screen.findByRole('dialog', { name: 'flag' })).toBeInTheDocument();
    expect(fetchKVHistory).toHaveBeenCalledWith('config', 'flag');
  });
});
