import { StatStrip } from '../page/StatStrip';
import type { KVEntry } from './types';

interface KVStatsCardsProps {
  entries: KVEntry[];
  buckets: string[];
}

export function KVStatsCards({ entries, buckets }: KVStatsCardsProps) {
  const lastUpdated = entries.length > 0
    ? new Date(Math.max(...entries.map(e => e.updated.getTime()))).toLocaleDateString()
    : 'Never';
  const totalRevisions = entries.reduce((sum, entry) => sum + entry.revision, 0);

  return (
    <StatStrip
      stats={[
        { label: 'Keys', value: entries.length.toLocaleString(), hint: `Across ${buckets.length} buckets` },
        { label: 'Buckets', value: buckets.length.toLocaleString(), hint: 'Active storage buckets' },
        { label: 'Last updated', value: lastUpdated, hint: 'Most recent update' },
        { label: 'Revisions', value: totalRevisions.toLocaleString(), hint: 'Cumulative revisions' },
      ]}
    />
  );
}
