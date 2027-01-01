import { useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';

import { Badge } from '../components/ui/badge';
import { PageHeader } from '../components/page/PageHeader';
import { Panel } from '../components/page/Panel';
import { Section } from '../components/page/Section';
import { STATE_BG, type StateLevel } from '../lib/state';
import { useNats } from '../hooks/useNats';
import { getOAuth2Providers, getMe } from '../services/api-client';

interface OAuth2Provider {
  name: string;
  clientId: string;
}

export function Settings() {
  const { status, error } = useNats();
  const [providers, setProviders] = useState<OAuth2Provider[]>([]);
  const [currentUser, setCurrentUser] = useState<string | null>(null);

  useEffect(() => {
    getOAuth2Providers()
      .then(setProviders)
      .catch(() => setProviders([]));
    getMe()
      .then((me) => setCurrentUser(me.username))
      .catch(() => setCurrentUser(null));
  }, []);

  const statusLevel: StateLevel | null =
    status === 'connected' ? 'ok' : status === 'connecting' ? 'warn' : status === 'error' ? 'crit' : null;

  return (
    <>
      <PageHeader title="Settings" description="Backend connection status and authentication configuration." />

      <Section title="Current session">
        <Panel className="divide-y">
          <Row label="Logged in as"><span className="font-medium">{currentUser || '…'}</span></Row>
        </Panel>
      </Section>

      <Section title="Backend connection" description="Status of the Go backend connection to the NATS server.">
        <Panel className="divide-y">
          <Row label="NATS connection">
            <span className="flex items-center gap-2 font-medium">
              <span className={`size-2 rounded-full ${statusLevel ? STATE_BG[statusLevel] : 'bg-muted-foreground'}`} aria-hidden />
              {status.charAt(0).toUpperCase() + status.slice(1)}
            </span>
          </Row>
          {error && (
            <div className="bg-state-crit-soft px-5 py-3 text-sm text-state-crit-on-soft">
              <p className="font-medium">Connection error</p>
              <p className="mt-0.5 break-words">{error}</p>
            </div>
          )}
          <p className="px-5 py-3 text-xs text-muted-foreground">
            The backend connects to NATS via TCP. All operations are proxied through the Go API server.
            Connection settings (NATS URL, credentials) are configured via environment variables on the backend.
          </p>
        </Panel>
      </Section>

      <Section title="OAuth2 providers" meta={providers.length} description="External authentication providers configured on the backend.">
        <Panel className="divide-y">
          {providers.length === 0 ? (
            <p className="px-5 py-4 text-sm text-muted-foreground">
              No OAuth2 providers configured. Set <code className="rounded bg-muted px-1">GOOGLE_CLIENT_ID</code> / <code className="rounded bg-muted px-1">GITHUB_CLIENT_ID</code> environment variables on the backend to enable them.
            </p>
          ) : (
            providers.map((provider) => (
              <Row
                key={provider.name}
                label={
                  <span className="flex items-center gap-3">
                    <ProviderIcon name={provider.name} />
                    <span>
                      <span className="block font-medium capitalize text-foreground">{provider.name}</span>
                      <span className="block text-xs">Client ID: {provider.clientId.substring(0, 20)}...</span>
                    </span>
                  </span>
                }
              >
                <Badge variant="secondary" className="bg-state-ok-soft text-state-ok-on-soft">Enabled</Badge>
              </Row>
            ))
          )}
        </Panel>
      </Section>

      <Section title="Configuration reference">
        <Panel className="divide-y">
          {CONFIG_REFERENCE.map(([label, vars]) => (
            <Row key={label} label={label}><code className="rounded bg-muted px-1.5 py-0.5 text-xs">{vars}</code></Row>
          ))}
        </Panel>
      </Section>
    </>
  );
}

const CONFIG_REFERENCE: [string, string][] = [
  ['Google OAuth2', 'GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET'],
  ['GitHub OAuth2', 'GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET'],
  ['Allowed users', 'ALLOWED_OAUTH2_USERS'],
];

/** One label/value line of a settings panel. */
function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0">{children}</span>
    </div>
  );
}

function ProviderIcon({ name }: { name: string }) {
  if (name === 'google') {
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24">
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
      </svg>
    );
  }
  if (name === 'github') {
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z" />
      </svg>
    );
  }
  return <ExternalLink className="h-4 w-4" />;
}
