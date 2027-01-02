import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useNatsStore } from '@/stores/nats-store';
import { WriteOnly } from './WriteOnly';

afterEach(() => useNatsStore.setState({ role: null }));

describe('WriteOnly', () => {
  it('shows write actions to admins', () => {
    useNatsStore.setState({ role: 'admin' });
    render(<WriteOnly><button>Delete stream</button></WriteOnly>);
    expect(screen.getByRole('button', { name: 'Delete stream' })).toBeInTheDocument();
  });

  it('hides them from viewers', () => {
    useNatsStore.setState({ role: 'viewer' });
    render(<WriteOnly><button>Delete stream</button></WriteOnly>);
    expect(screen.queryByRole('button', { name: 'Delete stream' })).toBeNull();
  });

  it('shows them while the role is still unknown, so admins never see a flicker', () => {
    render(<WriteOnly><button>Delete stream</button></WriteOnly>);
    expect(screen.getByRole('button', { name: 'Delete stream' })).toBeInTheDocument();
  });
});
