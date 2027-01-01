import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, AlertCircle } from 'lucide-react';

import { Button } from '../components/ui/button';
import { PageHeader } from '../components/page/PageHeader';
import { Panel } from '../components/page/Panel';
import { StatStrip } from '../components/page/StatStrip';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { useNats } from '../hooks/useNats';
import { fetchRoutes, fetchGateways, fetchLeafnodes, fetchAccounts } from '../services/api-client';
import { toast } from 'sonner';
import { RowSkeleton } from '../components/ui/skeletons';

import { RoutesTab, type RouteInfo } from '../components/cluster/RoutesTab';
import { GatewaysTab, type GatewayConnection } from '../components/cluster/GatewaysTab';
import { LeafnodesTab, type LeafConnection } from '../components/cluster/LeafnodesTab';
import { AccountsTab } from '../components/cluster/AccountsTab';

const TAB_KEY = 'nats-ui-cluster-tab';

export function Cluster() {
  const { isConnected } = useNats();
  const [routes, setRoutes] = useState<{ num_routes: number; routes: RouteInfo[] }>({ num_routes: 0, routes: [] });
  const [gateways, setGateways] = useState<{ outbound: GatewayConnection[]; inbound: GatewayConnection[] }>({ outbound: [], inbound: [] });
  const [leafnodes, setLeafnodes] = useState<{ count: number; leafs: LeafConnection[] }>({ count: 0, leafs: [] });
  const [accounts, setAccounts] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!isConnected) return;
    setError(null);
    try {
      const [routeData, gwData, leafData, acctData] = await Promise.all([
        fetchRoutes(), fetchGateways(), fetchLeafnodes(), fetchAccounts(),
      ]);

      const r = routeData as Record<string, unknown>;
      setRoutes({
        num_routes: (r.num_routes as number) || 0,
        routes: (r.routes as RouteInfo[]) || [],
      });

      const g = gwData as Record<string, unknown>;
      const outGw = g.outbound_gateways as Record<string, unknown> || {};
      const inGw = g.inbound_gateways as Record<string, unknown> || {};
      setGateways({
        outbound: Object.entries(outGw).map(([name, val]) => ({
          name,
          connection: val as GatewayConnection['connection'],
        })),
        inbound: Object.entries(inGw).map(([name, val]) => ({
          name,
          connection: val as GatewayConnection['connection'],
        })),
      });

      const l = leafData as Record<string, unknown>;
      setLeafnodes({
        count: (l.leafnodes as number) || 0,
        leafs: (l.leafs as LeafConnection[]) || [],
      });

      const a = acctData as Record<string, unknown>;
      setAccounts((a.accounts as string[]) || []);
    } catch (err) {
      console.error('Failed to fetch cluster data:', err);
      setError('Failed to fetch cluster data');
      toast.error('Failed to fetch cluster data');
    } finally {
      setLoading(false);
    }
  }, [isConnected]);

  useEffect(() => {
    loadData();
    if (!isConnected) return;
    const interval = setInterval(loadData, 10000);
    return () => clearInterval(interval);
  }, [isConnected, loadData]);

  if (!isConnected) {
    return <PageHeader title="Cluster" description="Connect to a NATS server to view cluster topology." />;
  }

  const totalGateways = gateways.outbound.length + gateways.inbound.length;

  return (
    <>
      <PageHeader title="Cluster" description="Routes, gateways, leaf nodes and accounts of this server" />

      {error && (
        <Panel className="flex items-center justify-between gap-4 border-destructive/40 bg-destructive/5 px-4 py-3">
          <div className="flex items-center gap-2 text-sm text-destructive">
            <AlertCircle className="h-4 w-4" aria-hidden />
            {error}
          </div>
          <Button variant="outline" size="sm" onClick={loadData}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            Retry
          </Button>
        </Panel>
      )}

      {loading && !error ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <RowSkeleton key={i} columns={4} />
          ))}
        </div>
      ) : (
        <>
          <StatStrip
            stats={[
              { label: 'Routes', value: routes.num_routes.toLocaleString() },
              { label: 'Gateways', value: totalGateways.toLocaleString() },
              { label: 'Leaf nodes', value: leafnodes.count.toLocaleString() },
              { label: 'Accounts', value: accounts.length.toLocaleString() },
            ]}
          />

          <Tabs
            defaultValue={localStorage.getItem(TAB_KEY) || 'routes'}
            onValueChange={(v) => localStorage.setItem(TAB_KEY, v)}
            className="gap-4"
          >
            <TabsList>
              <TabsTrigger value="routes" className="px-3">Routes</TabsTrigger>
              <TabsTrigger value="gateways" className="px-3">Gateways</TabsTrigger>
              <TabsTrigger value="leafnodes" className="px-3">Leaf nodes</TabsTrigger>
              <TabsTrigger value="accounts" className="px-3">Accounts</TabsTrigger>
            </TabsList>

            <TabsContent value="routes">
              <RoutesTab routes={routes.routes} />
            </TabsContent>
            <TabsContent value="gateways">
              <GatewaysTab outbound={gateways.outbound} inbound={gateways.inbound} />
            </TabsContent>
            <TabsContent value="leafnodes">
              <LeafnodesTab leafs={leafnodes.leafs} />
            </TabsContent>
            <TabsContent value="accounts">
              <AccountsTab accounts={accounts} />
            </TabsContent>
          </Tabs>
        </>
      )}
    </>
  );
}
