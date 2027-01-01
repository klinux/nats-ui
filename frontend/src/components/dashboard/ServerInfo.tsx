import { Server } from 'lucide-react';

import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';

interface ServerInfoProps {
  serverInfo: Record<string, unknown> | null;
}

/** Server identity; JetStream usage lives in JetStreamUsageCard. */
export function ServerInfo({ serverInfo }: ServerInfoProps) {
  return (
    <>
      {/* Server Information */}
      {serverInfo && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Server className="h-5 w-5" />
              Server Information
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div>
                <p className="text-sm text-muted-foreground">Server ID</p>
                <p className="font-mono text-sm truncate" title={String(serverInfo.server_id || '')}>
                  {String(serverInfo.server_id || 'Unknown')}
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Version</p>
                <p className="font-mono text-sm">{String(serverInfo.version || 'Unknown')}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Go Version</p>
                <p className="font-mono text-sm">{String(serverInfo.go || 'Unknown')}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">JetStream</p>
                <Badge variant={serverInfo.jetstream !== undefined ? 'default' : 'secondary'}>
                  {serverInfo.jetstream !== undefined ? 'Enabled' : 'Disabled'}
                </Badge>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

    </>
  );
}
