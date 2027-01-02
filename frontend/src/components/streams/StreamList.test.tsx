import { describe, it, expect, vi } from 'vitest';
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
