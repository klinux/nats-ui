import { Globe } from 'lucide-react';
import { EmptyState } from '../page/EmptyState';
import { Panel } from '../page/Panel';
import { Section } from '../page/Section';

export interface GatewayConnection {
  name: string;
  connection?: { ip?: string; port?: number; in_msgs?: number; out_msgs?: number };
}

interface GatewaysTabProps {
  outbound: GatewayConnection[];
  inbound: GatewayConnection[];
}

function GatewayList({ items, direction }: { items: GatewayConnection[]; direction: 'outbound' | 'inbound' }) {
  const outbound = direction === 'outbound';
  return (
    <Section title={outbound ? 'Outbound gateways' : 'Inbound gateways'} meta={items.length}>
      <Panel>
        {items.length === 0 ? (
          <EmptyState
            icon={Globe}
            title={outbound ? 'No outbound gateways' : 'No inbound gateways'}
            description={outbound ? 'Gateways connect separate NATS clusters.' : 'No remote cluster is connected to this one.'}
          />
        ) : (
          <ul className="divide-y">
            {items.map((gw) => (
              <li key={gw.name} className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm">
                <span className="truncate font-medium">{gw.name}</span>
                {gw.connection?.ip && (
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">
                    {gw.connection.ip}{gw.connection.port ? `:${gw.connection.port}` : ''}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </Section>
  );
}

export function GatewaysTab({ outbound, inbound }: GatewaysTabProps) {
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <GatewayList items={outbound} direction="outbound" />
      <GatewayList items={inbound} direction="inbound" />
    </div>
  );
}
