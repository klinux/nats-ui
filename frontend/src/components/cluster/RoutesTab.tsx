import { Network } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { EmptyState } from '../page/EmptyState';
import { Section } from '../page/Section';
import { TablePanel } from '../page/TablePanel';
import { formatBytes } from '../../lib/format';

export interface RouteInfo {
  rid: number;
  remote_id: string;
  ip: string;
  port: number;
  in_msgs: number;
  out_msgs: number;
  in_bytes: number;
  out_bytes: number;
  subscriptions: number;
}

interface RoutesTabProps {
  routes: RouteInfo[];
}

const COLUMNS = ['Route ID', 'Remote ID', 'IP', 'Port', 'In msgs', 'Out msgs', 'In bytes', 'Out bytes', 'Subs'];

export function RoutesTab({ routes }: RoutesTabProps) {
  return (
    <Section title="Cluster routes" meta={routes.length}>
      <TablePanel>
        {routes.length === 0 ? (
          <EmptyState
            icon={Network}
            title="No cluster routes"
            description="This server is running in standalone mode."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {COLUMNS.map((c) => <TableHead key={c}>{c}</TableHead>)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {routes.map((r) => (
                <TableRow key={r.rid}>
                  <TableCell className="font-mono text-xs">{r.rid}</TableCell>
                  <TableCell className="font-mono text-xs">{r.remote_id}</TableCell>
                  <TableCell>{r.ip}</TableCell>
                  <TableCell>{r.port}</TableCell>
                  <TableCell>{r.in_msgs?.toLocaleString()}</TableCell>
                  <TableCell>{r.out_msgs?.toLocaleString()}</TableCell>
                  <TableCell>{formatBytes(r.in_bytes || 0)}</TableCell>
                  <TableCell>{formatBytes(r.out_bytes || 0)}</TableCell>
                  <TableCell>{r.subscriptions?.toLocaleString()}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </TablePanel>
    </Section>
  );
}
