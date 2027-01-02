import { AlertCircle, Server } from 'lucide-react';

import { ConnectionStatus } from '../connection/ConnectionManager';

interface DisconnectedViewProps {
  status: string;
  error: string | null;
}

export function DisconnectedView({ status, error }: DisconnectedViewProps) {
  return (
    <div className="flex flex-1 items-center justify-center py-12">
      <div className="mx-auto max-w-xl space-y-6 px-4 text-center">
        <span className={`mx-auto flex size-12 items-center justify-center rounded-full ${status === 'error' ? 'bg-state-crit-soft' : 'bg-muted'}`}>
          {status === 'error' ? (
            <AlertCircle className="size-6 text-destructive" aria-hidden />
          ) : (
            <Server className="size-6 text-muted-foreground" aria-hidden />
          )}
        </span>

        <div>
          <h1 className="mb-3 text-xl font-semibold tracking-tight">
            {status === 'error' ? 'Connection failed' : 'Not connected'}
          </h1>

          {status === 'error' && error ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-state-crit/30 bg-state-crit-soft p-4 text-left">
                <p className="break-words font-mono text-sm text-state-crit-on-soft">{error}</p>
              </div>

              <TroubleshootingHints />
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-muted-foreground">
                Connect to a NATS server to view the dashboard
              </p>
              <TroubleshootingHints />
            </div>
          )}
        </div>

        <div className="w-full max-w-sm mx-auto">
          <ConnectionStatus />
        </div>

        {status === 'error' && (
          <div className="text-xs text-muted-foreground">
            You can update the connection settings in the Settings page
          </div>
        )}
      </div>
    </div>
  );
}

function TroubleshootingHints() {
  return (
    <div className="text-sm text-muted-foreground space-y-2">
      <p>Common issues and solutions:</p>
      <ul className="text-left space-y-1 max-w-md mx-auto">
        <li>• Check if NATS server is running</li>
        <li>• Verify WebSocket support is enabled on the server</li>
        <li>• Ensure the server port is accessible and not blocked by firewall</li>
        <li>• Check if the server URL and port are correct in settings</li>
      </ul>
    </div>
  );
}
