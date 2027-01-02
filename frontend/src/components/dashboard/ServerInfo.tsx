import { formatBytes } from '../../lib/format';
import { Panel } from '../page/Panel';
import { Section } from '../page/Section';
import { GRID_DIVIDERS } from '../page/StatStrip';
import { cn } from '@/lib/utils';

interface ServerInfoProps {
  serverInfo: Record<string, unknown> | null;
}

function field(info: Record<string, unknown>, key: string): string {
  const value = info[key];
  return value === undefined || value === null || value === '' ? '—' : String(value);
}

/** Server identity; health and JetStream state live in their own sections. */
export function ServerInfo({ serverInfo }: ServerInfoProps) {
  if (!serverInfo) return null;

  const named = serverInfo.server_name && serverInfo.server_name !== serverInfo.server_id;
  const rows: [string, string][] = [
    ...(named ? [['Server name', field(serverInfo, 'server_name')] as [string, string]] : []),
    ['Server ID', field(serverInfo, 'server_id')],
    ['Version', field(serverInfo, 'version')],
    ['Go', field(serverInfo, 'go')],
    ['Host', `${field(serverInfo, 'host')}:${field(serverInfo, 'port')}`],
    ['Max payload', typeof serverInfo.max_payload === 'number' ? formatBytes(serverInfo.max_payload) : '—'],
  ];

  return (
    <Section title="Server">
      <Panel>
        <dl className="grid sm:grid-cols-2 lg:grid-cols-3">
          {rows.map(([label, value]) => (
            <div key={label} className={cn("min-w-0 px-5 py-3", GRID_DIVIDERS)}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-0.5 truncate font-mono text-[13px]" title={value}>{value}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </Section>
  );
}
