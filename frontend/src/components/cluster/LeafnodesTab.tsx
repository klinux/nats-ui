import { Leaf } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { EmptyState } from '../page/EmptyState';
import { Section } from '../page/Section';
import { TablePanel } from '../page/TablePanel';
import { formatBytes } from '../../lib/format';

export interface LeafConnection {
  name: string;
  ip: string;
  port: number;
  account: string;
  in_msgs: number;
  out_msgs: number;
  in_bytes: number;
  out_bytes: number;
  subscriptions: number;
}

interface LeafnodesTabProps {
  leafs: LeafConnection[];
}

const COLUMNS = ['Name', 'IP', 'Port', 'Account', 'In msgs', 'Out msgs', 'In bytes', 'Out bytes', 'Subs'];

export function LeafnodesTab({ leafs }: LeafnodesTabProps) {
  return (
    <Section title="Leaf connections" meta={leafs.length}>
      <TablePanel>
        {leafs.length === 0 ? (
          <EmptyState
            icon={Leaf}
            title="No leaf node connections"
            description="Leaf nodes extend a NATS cluster without full mesh routing."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {COLUMNS.map((c) => <TableHead key={c}>{c}</TableHead>)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {leafs.map((l, i) => (
                <TableRow key={`${l.ip}-${l.port}-${i}`}>
                  <TableCell className="font-medium">{l.name || '—'}</TableCell>
                  <TableCell>{l.ip}</TableCell>
                  <TableCell>{l.port}</TableCell>
                  <TableCell className="font-mono text-xs">{l.account || '—'}</TableCell>
                  <TableCell>{l.in_msgs?.toLocaleString()}</TableCell>
                  <TableCell>{l.out_msgs?.toLocaleString()}</TableCell>
                  <TableCell>{formatBytes(l.in_bytes || 0)}</TableCell>
                  <TableCell>{formatBytes(l.out_bytes || 0)}</TableCell>
                  <TableCell>{l.subscriptions?.toLocaleString()}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </TablePanel>
    </Section>
  );
}
