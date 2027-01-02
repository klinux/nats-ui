import { useNatsStore } from '@/stores/nats-store';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { StreamList } from './StreamList';
import type { StreamInfo } from './types';

const ORDERS: StreamInfo = {
  name: 'ORDERS', subjects: ['orders.>'], description: '', retention: 'limits', storage: 'file',
  messages: 0, bytes: 0, maxMsgs: 10, maxBytes: 20, maxAge: 0, replicas: 1,
  created: new Date(0), consumers: 0, sealed: false,
};

describe('StreamList', () => {
  afterEach(() => useNatsStore.setState({ role: null }));

  it('keeps export available but hides stream edits from viewers', async () => {
    useNatsStore.setState({ role: 'viewer' });
    const noop = vi.fn();
    render(
      <StreamList streams={[ORDERS]} loading={false} onCreateOpen={noop} onSelectStream={noop}
        onViewMessages={noop} onPurgeStream={noop} onDeleteStream={noop} onExportStream={noop}
        onEditStream={noop} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'More actions for ORDERS' }));
    expect(await screen.findByRole('menuitem', { name: /Export config/ })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Edit|Purge|Delete/ })).toBeNull();
  });

  it('offers to edit a stream from its actions menu', async () => {
    const user = userEvent.setup();
    const onEditStream = vi.fn();
    const noop = vi.fn();
    render(
      <StreamList streams={[ORDERS]} loading={false} onCreateOpen={noop} onSelectStream={noop}
        onViewMessages={noop} onPurgeStream={noop} onDeleteStream={noop} onExportStream={noop}
        onEditStream={onEditStream} />,
    );

    await user.click(screen.getByRole('button', { name: 'More actions for ORDERS' }));
    await user.click(await screen.findByRole('menuitem', { name: /Edit stream/ }));

    expect(onEditStream).toHaveBeenCalledWith(ORDERS);
  });
});
