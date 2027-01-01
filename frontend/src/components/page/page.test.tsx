import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PageHeader } from './PageHeader';
import { Section } from './Section';
import { StatStrip } from './StatStrip';

describe('page primitives', () => {
  it('gives the page one h1 and its actions', () => {
    render(<PageHeader title="Streams" description="All streams" actions={<button>Create</button>} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Streams' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create' })).toBeInTheDocument();
  });

  it('names a section by its heading', () => {
    render(<Section title="Consumers" meta={3}><p>rows</p></Section>);
    const region = screen.getByRole('region', { name: /Consumers/ });
    expect(within(region).getByText('rows')).toBeInTheDocument();
  });

  it('pairs each figure with its label', () => {
    render(<StatStrip stats={[{ label: 'Routes', value: 0 }, { label: 'Uptime', value: '58s', hint: 'since start' }]} />);
    const terms = screen.getAllByRole('term').map((t) => t.textContent);
    expect(terms).toEqual(['Routes', 'Uptime']);
    expect(screen.getByText('58s')).toBeInTheDocument();
    expect(screen.getByText('since start')).toBeInTheDocument();
  });
});
