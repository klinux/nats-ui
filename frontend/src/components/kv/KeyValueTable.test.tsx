import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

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
