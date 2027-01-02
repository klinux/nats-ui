# Configuration Guide

NATS UI is configured entirely through environment variables. No config files are needed.

## Table of Contents

- [Features](#features)
  - [Dashboard](#dashboard)
  - [Streams](#streams)
  - [Consumers](#consumers)
  - [Key-Value Store](#key-value-store)
  - [Messages](#messages)
  - [Server Monitoring](#server-monitoring)
- [NATS Connection](#nats-connection)
- [Authentication](#authentication)
  - [Username/Password](#usernamepassword)
  - [JWT](#jwt)
  - [Server-Sent Events](#server-sent-events)
- [OAuth2 / OIDC Providers](#oauth2--oidc-providers)
  - [Google](#google)
  - [GitHub](#github)
  - [Keycloak](#keycloak)
  - [Generic OIDC](#generic-oidc)
  - [Restricting Access](#restricting-access)
- [Deployment](#deployment)
  - [Docker Compose](#docker-compose)
  - [Docker Standalone](#docker-standalone)
  - [Helm / Kubernetes](#helm--kubernetes)
- [Hardening](#hardening)
  - [Metrics](#metrics)
- [API Reference](#api-reference)
- [Environment Variables Reference](#environment-variables-reference)

---

## Features

### Dashboard

The dashboard provides an overview of your NATS server:

- Message throughput, with connections, subscriptions and uptime beside it
- **Server health** from the NATS `/healthz` endpoint. An unhealthy server shows
  the reason NATS gives; an unreachable monitoring endpoint is reported as such,
  not as a server fault. Also shows whether JetStream is enabled and the
  cumulative slow-consumer count.
- **JetStream usage** — memory and storage against the server's configured
  limits, coloured amber from 75% and red from 90% (writes are refused once a
  store is full), plus stream, consumer and message counts and API errors
- Server version and identity
- Refreshes every 5 seconds

### Streams

Full lifecycle management for JetStream streams.

**What you can do:**

- **List** all streams with their state (messages, bytes, consumers)
- **Create** a stream with:
  - Name and subject patterns (supports wildcards like `orders.>`)
  - Retention policy: `limits` (default), `interest`, or `workqueue`
  - Storage type: `file` (persistent) or `memory` (fast)
  - Limits: max messages and max bytes (`-1` = unlimited), max age (TTL, `0` = forever)
  - Replication factor for clustered setups
- **Edit** a stream from its actions menu: subjects, description, limits,
  replicas, sources, and retention between `limits` and `interest`. Storage,
  the mirror, and a `workqueue` retention are fixed at creation; the form
  shows them locked, since JetStream refuses to change them
- **View messages** stored in a stream (last N messages, up to 100)
- **Purge** all messages from a stream
- **Delete** a stream entirely

### Consumers

Manage consumers attached to streams.

**What you can do:**

- **List** all consumers for a given stream
- **Create** a consumer with:
  - Name and optional subject filter
  - Deliver policy: `all`, `last`, `new`, `by_start_sequence`, `by_start_time`
  - Ack policy: `explicit` (default), `none`, `all`
  - Max deliver attempts (redelivery limit)
  - Max ack pending (backpressure control)
  - Durable or ephemeral mode
- **Inspect** consumer state:
  - Delivered / acknowledged message counts
  - Pending messages and pending acks
  - Waiting pull requests
- **Edit** a consumer from its actions menu: description, filter subject,
  max deliver, max ack pending and ack wait. Ack and deliver policy are fixed
  at creation
- **Delete** a consumer

### Key-Value Store

Manage NATS KV buckets and their entries.

**What you can do:**

- **List** all KV buckets with stats (keys count, bytes, history depth, TTL)
- **Create** a bucket with optional TTL and history depth
- **Delete** a bucket
- **Browse** all keys in a bucket
- **Get** a key's value with revision number and creation timestamp
- **Put** (create or update) a key's value
- **Delete** a specific key
- **History** of a key: every revision the bucket keeps (up to its history depth), with puts, deletes and purges. Compare an older value with the current one and restore it, which writes it again as a new revision; the history itself is never rewritten.

### Messages

Real-time messaging — publish, subscribe, and request-reply.

**What you can do:**

- **Publish** a message to any subject with:
  - Custom payload (JSON or text)
  - Custom headers
- **Subscribe** to subjects in real-time via Server-Sent Events (SSE):
  - Supports wildcards (`orders.>`, `events.*`)
  - Live message stream with subject, payload, headers, and timestamp
  - Automatic keepalive (30s ping)
- **Request-Reply** — send a request and wait for a response:
  - Configurable timeout: default 5 seconds, at most 30 seconds
  - Returns the reply, or `503` when nothing listens on the subject and `504`
    when no reply arrives in time
  - The subject must be literal (no `*` or `>`)
- **View active subjects** — see all subjects with active subscriptions across connections

### Server Monitoring

Inspect the NATS server state in detail.

**What you can do:**

- **Server info** — version, uptime, connections, memory, CPU, slow consumers
- **Connections** — list all active client connections with optional subscription details
- **JetStream info** — storage usage, stream/consumer counts, cluster state, API stats
- **Subscriptions** — view all active subscriptions across the server
- **Routes** — inspect inter-server routes in a cluster
- **Health check** — `GET /api/health` returns connection status (useful for liveness probes)

---

## NATS Connection

NATS UI connects to a NATS server via the standard client protocol. JetStream must be enabled on the server.

| Variable | Default | Description |
|----------|---------|-------------|
| `NATS_URL` | `nats://localhost:4222` | NATS server address |
| `NATS_USER` | `admin` | NATS authentication user |
| `NATS_PASS` | _(empty)_ | NATS authentication password |

Example with authentication:

```bash
NATS_URL=nats://nats.production.internal:4222
NATS_USER=nats-ui
NATS_PASS=strong-password
```

For TLS connections, use `tls://` scheme in `NATS_URL`.

---

## Authentication

NATS UI requires authentication to access the dashboard. Two mechanisms are available: username/password and OAuth2/OIDC. Both can be active simultaneously.

### Username/Password

A single admin account is configured via environment variables:

| Variable | Default | Description |
|----------|---------|-------------|
| `ADMIN_USER` | `admin` | Login username |
| `ADMIN_PASS` | `admin` | Login password (bcrypt-hashed internally) |

Change these in production:

```bash
ADMIN_USER=admin
ADMIN_PASS=a-secure-password
```

`ADMIN_PASS` may be at most 72 bytes, the most bcrypt can hash; the backend
refuses to start with a longer one rather than silently ignoring the rest.

### JWT

All sessions (both password and OAuth2) are backed by JWT tokens with a 24-hour expiry.

| Variable | Default | Description |
|----------|---------|-------------|
| `JWT_SECRET` | `change-me-in-production` | HMAC-SHA256 signing key |

Use a strong random string in production:

```bash
JWT_SECRET=$(openssl rand -hex 32)
```

In production the backend **refuses to start** with the default `JWT_SECRET` or
`ADMIN_PASS` — anyone knowing them could mint a valid session. See
[Hardening](#hardening) for the override used by local development.

### Server-Sent Events

The live views (message subscribe, system events, KV watch) use SSE. The
browser's `EventSource` cannot send an `Authorization` header, so these
endpoints authenticate with a **stream ticket** instead: a JWT scoped with
`aud: "sse"` and a two-minute expiry, obtained from
`POST /api/auth/stream-ticket` with the normal session token, then passed as
`?ticket=`.

A ticket is deliberately not interchangeable with a session token — the session
token is rejected on SSE routes and the ticket is rejected everywhere else — so
the long-lived credential never appears in a URL, where proxies would log it.
The frontend mints a fresh ticket for every connection attempt, so the short
expiry never interferes with reconnects.

---

## Hardening

| Variable | Default | Description |
|----------|---------|-------------|
| `TRUSTED_PROXIES` | _(empty)_ | Comma-separated proxy IPs/CIDRs allowed to set `X-Forwarded-For`. Empty means trust none. |
| `MAX_UPLOAD_SIZE` | `104857600` | Object store upload ceiling in bytes (100 MiB). Larger uploads get `413`. |
| `SSE_MAX_STREAMS` | `200` | Concurrent live streams across all users. `0` lifts the cap. |
| `SSE_MAX_STREAMS_PER_USER` | `20` | Concurrent live streams per user. `0` lifts the cap. |
| `RATE_LIMIT_RPS` | `20` | Per-IP request rate (burst is 2×). |
| `CORS_ORIGINS` | `*` | Comma-separated allowed origins. Credentials are only allowed when this is not `*`. |
| `ALLOW_INSECURE_DEFAULTS` | `false` | Permit the default `JWT_SECRET`/`ADMIN_PASS`, and `ALLOWED_OAUTH2_USERS=*` with an OAuth2 provider, in production. Development only. |
| `METRICS_ADDR` | _(empty)_ | `host:port` for a separate listener that serves only `/metrics`. Empty means no listener. |
| `METRICS_TOKEN` | _(empty)_ | Bearer token `/metrics` requires, at least 16 characters. Alone, it serves `/metrics` on the API port. |
| `AUDIT_SUBJECT` | _(empty)_ | NATS subject every audit entry is also published to. Must be a literal subject. |

### Trusted proxies

Client IPs are what the rate limiter counts, so they must not be forgeable. By
default no proxy is trusted and the IP comes from the connection itself. Behind
an ingress or load balancer, list its addresses — otherwise every request is
attributed to the proxy and one noisy client can rate-limit everybody (and, with
the login lockout below, lock everybody out of the password login):

```bash
TRUSTED_PROXIES=10.0.0.0/8,192.168.0.0/16
```

### Login lockout

`POST /api/auth/login` has its own brute-force guard, on top of the general
rate limit. Failed attempts are counted in a 15-minute window:

- **10 failures from one client IP** block that IP from the password login.
- **50 failures for one username** block that username from every IP, so a
  distributed guess cannot get around the per-IP limit.

While blocked, the login answers `429 Too Many Requests` with a `Retry-After`
header — even when the password is right, so a lockout cannot be used to test
guesses. The window starts at the first failure and the block lifts when it
ends. A successful login clears the count for that IP only; the username count
keeps running, so logging in yourself does not reset an attack in progress.
Unknown usernames count too, and take as long to refuse as the real one.

Counters live in memory: they reset on restart and are per replica.

### Request limits

- **Request bodies** other than object uploads are capped at 8 MiB, well above
  NATS's default 1 MiB `max_payload`. Larger ones get `413`.
- **Request-reply** waits at most 30 seconds, and stops waiting as soon as the
  browser disconnects. A longer `timeout` is refused with `400`.
- **Live streams** (message subscribe, KV watch, system events) each hold a
  NATS subscription while open. Past `SSE_MAX_STREAMS_PER_USER` for one user,
  or `SSE_MAX_STREAMS` overall, a new stream gets `429` with `Retry-After`;
  the UI keeps retrying with backoff and connects once another view closes.

### Security headers

Every response — API, static assets and the page itself — carries a
Content-Security-Policy that only runs scripts served by NATS UI (no inline
script, no `eval`), plus `X-Frame-Options: DENY`, `X-Content-Type-Options:
nosniff`, `Referrer-Policy: no-referrer` and a restrictive
`Permissions-Policy`. The only third-party origins allowed are the Google Fonts
hosts.

`Strict-Transport-Security` is sent only when `BASE_URL` starts with
`https://`, so set `BASE_URL` to the public HTTPS address behind your ingress.

### Audit log

Every request that changes something writes one JSON line to stdout, next to
the access log: creating, editing, deleting, purging or sealing a stream;
creating, pausing, resuming, deleting or fetching from a consumer; KV and
object store writes; publish and request-reply; benchmark runs. Refused
requests are recorded too (no session, a read-only account, a bad name), and
so is every login attempt: password logins, failed or not, lockouts, and OAuth2
callbacks. Reads are not recorded, nor is the ticket a live view asks for.

```json
{"log":"audit","time":"2027-01-01T12:00:00Z","user":"alice@example.com","role":"admin","ip":"203.0.113.7","method":"DELETE","route":"/api/streams/:name","resource":{"stream":"ORDERS"},"status":204}
```

| Field | Meaning |
|-------|---------|
| `log` | Always `audit`; filter on it to separate these lines from the access log |
| `time` | When the request finished, UTC |
| `user` | The session's user; for a login, the username or email that was tried. Absent when unknown |
| `role` | `admin` or `viewer`, when the request had a session |
| `ip` | Client address, as resolved through `TRUSTED_PROXIES` |
| `method`, `route` | HTTP method and route template (`:name`, not the value) |
| `resource` | What was touched: `stream`, `consumer`, `bucket`, `key`, `object` or `subject`. For a create it is the name from the request |
| `status` | HTTP status returned |

Request bodies, message payloads, values and headers (tokens included) are
never recorded.

Set `AUDIT_SUBJECT` to also publish each entry to NATS, and capture that
subject in a stream to keep the trail inside NATS:

```bash
AUDIT_SUBJECT=audit.nats-ui
nats stream add AUDIT --subjects audit.nats-ui --max-age 90d --defaults
```

Publishing is fire-and-forget: if NATS is unreachable the entry is still
written to stdout and the failure is logged. A subject with wildcards or
spaces stops the server at startup.

### Insecure defaults

`docker-compose.yml` sets `ALLOW_INSECURE_DEFAULTS=true` because it ships
development credentials. The Helm chart instead generates a strong
`JWT_SECRET` and `ADMIN_PASS` on first install when none are supplied, reusing
whatever the existing Secret holds so an upgrade does not invalidate active
sessions:

```bash
kubectl get secret nats-ui -o jsonpath='{.data.ADMIN_PASS}' | base64 -d
```

### Metrics

The backend keeps Prometheus metrics in the text exposition format. What the
two variables set decides where `/metrics` is served. It is never served
on the API port without a token:

| `METRICS_ADDR` | `METRICS_TOKEN` | `/metrics` |
|----------------|-----------------|------------|
| empty | empty | Not served (default) |
| `:9090` | empty | On port 9090 only, unauthenticated: keep that port off the public network |
| `:9090` | set | On port 9090 only, with `Authorization: Bearer <token>` |
| empty | set | On the API port, with `Authorization: Bearer <token>` |

The metrics listener serves nothing else: `/api/...` on it is a `404`. The
server refuses to start if `METRICS_TOKEN` is shorter than 16 characters, if
`METRICS_ADDR` is not a `host:port`, or if it uses the same port as `PORT`.

| Metric | Type | Labels |
|--------|------|--------|
| `nats_ui_http_requests_total` | counter | `method`, `route`, `code` |
| `nats_ui_http_request_duration_seconds` | histogram | `method`, `route` |
| `nats_ui_sse_streams_open` | gauge | — |
| `nats_ui_login_failures_total` | counter | — |
| `nats_ui_login_lockouts_total` | counter | — |
| `nats_ui_nats_connected` | gauge | — (`1` connected, `0` not) |

`route` is the route template, such as `/api/streams/:name`, never the
requested path, and `unmatched` for requests no route matched, so stream
and bucket names do not become labels. Methods outside the standard HTTP set
are reported as `OTHER`. `nats_ui_login_failures_total` counts wrong
credentials; `nats_ui_login_lockouts_total` counts attempts refused by the
[login lockout](#login-lockout).

```bash
curl -H "Authorization: Bearer $METRICS_TOKEN" http://localhost:9090/metrics
```

In Helm, `metrics.enabled=true` sets `METRICS_ADDR` to `:<metrics.port>` and
adds a `metrics` port to the container and the Service. `metrics.token` goes
to the Secret. With `existingSecret`, put `METRICS_TOKEN` in it and set
`metrics.tokenInExistingSecret=true`.
`metrics.serviceMonitor.enabled=true` adds a Prometheus Operator
`ServiceMonitor`, which sends the token as a Bearer when one is configured:

```yaml
metrics:
  enabled: true
  port: 9090
  token: a-long-random-scrape-token
  serviceMonitor:
    enabled: true
    interval: 30s
    labels:
      release: prometheus
```

---

## OAuth2 / OIDC Providers

OAuth2 providers are optional. A provider is enabled when its client ID is set. Multiple providers can be active at the same time — they all appear as buttons on the login page.

Every provider requires `BASE_URL` to be set correctly for callback redirects:

| Variable | Default | Description |
|----------|---------|-------------|
| `BASE_URL` | `http://localhost:3001` | Public URL of the backend (used to build OAuth2 callback URLs) |

The callback URL registered with each provider must be:

```
{BASE_URL}/api/auth/oauth2/{provider}/callback
```

Where `{provider}` is `google`, `github`, `keycloak`, or `oidc`.

### Google

1. Go to [Google Cloud Console](https://console.cloud.google.com/apis/credentials)
2. Create an OAuth 2.0 Client ID (type: Web application)
3. Add the authorized redirect URI: `{BASE_URL}/api/auth/oauth2/google/callback`
4. Set the environment variables:

```bash
GOOGLE_CLIENT_ID=123456789.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-xxxxx
```

Scopes requested: `openid email profile`

### GitHub

1. Go to [GitHub Developer Settings](https://github.com/settings/developers)
2. Create a new OAuth App
3. Set the authorization callback URL: `{BASE_URL}/api/auth/oauth2/github/callback`
4. Set the environment variables:

```bash
GITHUB_CLIENT_ID=Iv1.xxxxxxxxxx
GITHUB_CLIENT_SECRET=xxxxxxxxxxxxxxxx
```

Scopes requested: `read:user user:email`

> NATS UI reads the address from GitHub's `/user/emails` API and only accepts a **verified** one, preferring the primary. The profile email is ignored, because GitHub does not promise it is verified.

### Keycloak

NATS UI builds the OAuth2 endpoints from the Keycloak base URL and realm name. No discovery request is needed.

1. In Keycloak, create a new client in your realm with:
   - Client type: OpenID Connect
   - Valid redirect URIs: `{BASE_URL}/api/auth/oauth2/keycloak/callback`
   - Client authentication: On (to get a client secret)
2. Set the environment variables:

```bash
KEYCLOAK_URL=https://keycloak.example.com
KEYCLOAK_REALM=my-realm
KEYCLOAK_CLIENT_ID=nats-ui
KEYCLOAK_CLIENT_SECRET=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
```

| Variable | Default | Description |
|----------|---------|-------------|
| `KEYCLOAK_URL` | _(empty)_ | Keycloak base URL (e.g. `https://keycloak.example.com`) |
| `KEYCLOAK_REALM` | `master` | Keycloak realm name |
| `KEYCLOAK_CLIENT_ID` | _(empty)_ | Client ID |
| `KEYCLOAK_CLIENT_SECRET` | _(empty)_ | Client secret |

The following endpoints are derived automatically:

```
Auth:     {KEYCLOAK_URL}/realms/{KEYCLOAK_REALM}/protocol/openid-connect/auth
Token:    {KEYCLOAK_URL}/realms/{KEYCLOAK_REALM}/protocol/openid-connect/token
UserInfo: {KEYCLOAK_URL}/realms/{KEYCLOAK_REALM}/protocol/openid-connect/userinfo
```

Scopes requested: `openid email profile`

### Generic OIDC

For any OpenID Connect-compliant provider (Auth0, Okta, Azure AD, Authentik, Zitadel, etc.), NATS UI uses the standard discovery mechanism.

At startup, it fetches `{OIDC_ISSUER_URL}/.well-known/openid-configuration` to discover the authorization, token, and userinfo endpoints automatically.

1. Create a client/application in your identity provider
2. Set the redirect URI: `{BASE_URL}/api/auth/oauth2/oidc/callback`
3. Set the environment variables:

```bash
OIDC_NAME=Corporate SSO
OIDC_ISSUER_URL=https://auth.example.com/realms/corp
OIDC_CLIENT_ID=nats-ui
OIDC_CLIENT_SECRET=your-client-secret
OIDC_SCOPES=openid email profile
```

| Variable | Default | Description |
|----------|---------|-------------|
| `OIDC_NAME` | `SSO` | Display name shown on the login button |
| `OIDC_ISSUER_URL` | _(empty)_ | Issuer URL (must serve `/.well-known/openid-configuration`) |
| `OIDC_CLIENT_ID` | _(empty)_ | Client ID |
| `OIDC_CLIENT_SECRET` | _(empty)_ | Client secret |
| `OIDC_SCOPES` | `openid email profile` | Space-separated scopes |
| `OIDC_TRUST_UNVERIFIED_EMAIL` | `false` | Accept logins whose userinfo has no `email_verified` claim. An explicit `false` is still refused. |

**Provider examples:**

| Provider | Issuer URL format |
|----------|-------------------|
| Auth0 | `https://your-tenant.auth0.com/` |
| Okta | `https://your-org.okta.com/oauth2/default` |
| Azure AD | `https://login.microsoftonline.com/{tenant-id}/v2.0` |
| Authentik | `https://auth.example.com/application/o/nats-ui/` |
| Zitadel | `https://your-instance.zitadel.cloud` |

> The OIDC provider's userinfo endpoint must return a JSON object with an `email` field and `email_verified: true`. Some providers, Azure AD among them, never send `email_verified`; for those, set `OIDC_TRUST_UNVERIFIED_EMAIL=true` only if the provider itself guarantees the address belongs to the user.

### Verified emails

Every provider must vouch that the email is verified before the allowlist is
consulted — anyone can type someone else's address into their own account, so
an unverified one proves nothing. Google is checked through `verified_email`,
Keycloak and generic OIDC through `email_verified`, and GitHub through its
verified-address list. A login without a verified email gets `403`.

### Restricting Access

`ALLOWED_OAUTH2_USERS` decides who may log in. It takes exact addresses and
`@domain` entries, matched case-insensitively:

```bash
ALLOWED_OAUTH2_USERS=alice@example.com,@corp.example.com
```

A `@domain` entry matches that domain only — not subdomains and not
look-alikes such as `corp.example.com.evil.io`.

`*` allows every account the provider has — for Google, every Google account in
the world. In production the backend therefore **refuses to start** with `*`
while an OAuth2 provider is enabled (and the Helm chart refuses to render).
`ALLOW_INSECURE_DEFAULTS=true` overrides this for development.

### Read-only users

`VIEWER_OAUTH2_USERS` takes the same entries and lets those people sign in
with a **read-only** session: they see every page, but every change (create,
edit, delete, purge, publish, request-reply, fetching from a consumer, running
a benchmark) is refused with `403`, and the UI hides those actions. Live views
still work.

`ALLOWED_OAUTH2_USERS` grants admin and wins when someone is in both lists, so
a whole domain can be read-only while a few of its people administer:

```bash
ALLOWED_OAUTH2_USERS=alice@corp.example.com,bob@corp.example.com
VIEWER_OAUTH2_USERS=@corp.example.com
```

Leave `ALLOWED_OAUTH2_USERS` at `*` and everyone is an admin, so set it when
you use viewers. `VIEWER_OAUTH2_USERS=*` is refused in production with a
provider enabled, like `ALLOWED_OAUTH2_USERS=*`. The password login
(`ADMIN_USER`) is always an admin.

The role travels in the session token; `GET /api/auth/me` returns it. Sessions
issued before roles existed count as admin until they expire.

---

## Deployment

### Docker Compose

The included `docker-compose.yml` runs both NATS (with JetStream) and NATS UI.

```bash
cp .env.example .env
# Edit .env with your values
docker compose up -d
```

The NATS server is configured with JetStream, persistent storage, and a healthcheck. NATS UI waits for NATS to be healthy before starting.

**Exposed ports:**

| Port | Service |
|------|---------|
| `4222` | NATS client connections |
| `8222` | NATS HTTP monitoring |
| `8080` | NATS UI web interface |

### Docker Standalone

If you already have a NATS server, run only the UI:

```bash
docker build -t nats-ui .

docker run -d --name nats-ui \
  -p 8080:8080 \
  -e NATS_URL=nats://your-nats:4222 \
  -e ADMIN_PASS=changeme \
  -e JWT_SECRET=$(openssl rand -hex 32) \
  nats-ui
```

### Helm / Kubernetes

The Helm chart is published to `oci://ghcr.io/klinux/charts/nats-ui` with every
release (add `--version X.Y.Z` to pin one); its source is in `helm/nats-ui/`. It
creates a Deployment, Service, ConfigMap, and Secret.

**Basic install:**

```bash
helm install nats-ui oci://ghcr.io/klinux/charts/nats-ui \
  --set config.natsURL=nats://nats:4222 \
  --set secrets.adminPass=changeme \
  --set secrets.jwtSecret=your-secret
```

**With Ingress:**

```bash
helm install nats-ui oci://ghcr.io/klinux/charts/nats-ui \
  --set ingress.enabled=true \
  --set ingress.className=nginx \
  --set "ingress.hosts[0].host=nats-ui.example.com" \
  --set "ingress.hosts[0].paths[0].path=/" \
  --set "ingress.hosts[0].paths[0].pathType=Prefix"
```

**With Gateway API:**

```bash
helm install nats-ui oci://ghcr.io/klinux/charts/nats-ui \
  --set gateway.enabled=true \
  --set "gateway.parentRefs[0].name=my-gateway" \
  --set "gateway.hostnames[0]=nats-ui.example.com"
```

**With Keycloak (values file):**

```yaml
# values-production.yaml
config:
  natsURL: nats://nats:4222
  baseURL: https://nats-ui.example.com

secrets:
  adminPass: changeme
  jwtSecret: your-secret

oauth2:
  keycloak:
    url: https://keycloak.example.com
    realm: production
    clientID: nats-ui
    clientSecret: your-keycloak-secret
  allowedUsers: "admin@example.com,ops@example.com"

ingress:
  enabled: true
  className: nginx
  hosts:
    - host: nats-ui.example.com
      paths:
        - path: /
          pathType: Prefix
  tls:
    - secretName: nats-ui-tls
      hosts:
        - nats-ui.example.com
```

```bash
helm install nats-ui oci://ghcr.io/klinux/charts/nats-ui -f values-production.yaml
```

**Using an existing Kubernetes Secret:**

If you manage secrets externally (e.g. Sealed Secrets, External Secrets Operator), create a secret with the required keys and reference it:

```bash
helm install nats-ui oci://ghcr.io/klinux/charts/nats-ui \
  --set existingSecret=my-nats-ui-secret
```

The secret must contain: `NATS_PASS`, `ADMIN_PASS`, `JWT_SECRET`, and any OAuth2 client IDs/secrets you need.

---

## API Reference

All endpoints are under `/api`. Protected routes require `Authorization: Bearer <token>`.

### Authentication

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/auth/login` | No | Login with username/password, returns JWT |
| GET | `/api/auth/me` | Yes | Current user: `{username, role}`, role `admin` or `viewer` |
| POST | `/api/auth/stream-ticket` | Yes | Mint a short-lived SSE ticket (see [Server-Sent Events](#server-sent-events)) |
| GET | `/api/auth/oauth2/providers` | No | List enabled OAuth2 providers |
| GET | `/api/auth/oauth2/:provider/authorize` | No | Redirect to OAuth2 provider |
| GET | `/api/auth/oauth2/:provider/callback` | No | OAuth2 callback, returns JWT via redirect |

### Server

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/health` | Health check (public) |
| GET | `/api/server/info` | Server metrics (varz) |
| GET | `/api/server/connections` | Active connections (query: `subs` to include subscriptions) |
| GET | `/api/server/jetstream` | JetStream status and stats |
| GET | `/api/server/subscriptions` | All active subscriptions |
| GET | `/api/server/routes` | Cluster routes |
| GET | `/api/server/events` | System events over SSE (ticket auth) |

### Streams

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/streams` | List all streams |
| POST | `/api/streams` | Create a stream |
| GET | `/api/streams/:name` | Get stream details |
| PUT | `/api/streams/:name` | Update stream config (see below) |
| DELETE | `/api/streams/:name` | Delete a stream |
| POST | `/api/streams/:name/purge` | Purge all messages |
| GET | `/api/streams/:name/messages` | Fetch messages (query: `last`, max 100) |

`PUT /api/streams/:name` takes the create body without `name` (the name comes
from the path): `subjects`, `description`, `retention`, `storage`, `maxMsgs`,
`maxBytes`, `maxAge` (seconds), `replicas`, `mirror`, `sources`. The fields are
merged onto the stream's current config, so settings the body does not carry
(duplicate window, max message size, discard policy, …) keep their values.

### Consumers

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/consumers` | List every consumer across all streams (one request) |
| GET | `/api/streams/:name/consumers` | List consumers for a stream |
| POST | `/api/streams/:name/consumers` | Create a consumer |
| GET | `/api/streams/:name/consumers/:consumer` | Get consumer details |
| PUT | `/api/streams/:name/consumers/:consumer` | Update a consumer (see below) |
| DELETE | `/api/streams/:name/consumers/:consumer` | Delete a consumer |
| POST | `/api/streams/:name/consumers/:consumer/pause` | Pause a consumer |
| POST | `/api/streams/:name/consumers/:consumer/resume` | Resume a consumer |
| POST | `/api/streams/:name/consumers/:consumer/next` | Browse the next messages. Non-destructive by default (messages are nak'd and stay available); pass `ack=true` to consume them. Query: `batch` (1–100). |

`PUT /api/streams/:name/consumers/:consumer` accepts any of `description`,
`filterSubject`, `maxDeliver` (`-1` = unlimited), `maxAckPending` (`-1` =
unlimited) and `ackWait` (seconds). A field left out keeps its current value;
nothing else about the consumer changes.

When JetStream refuses an edit (changing storage, the mirror, retention to or
from `workqueue`, an ack or deliver policy, more replicas than the cluster
has, …) both endpoints answer `400` with `{"error": "<JetStream's reason>"}`,
plus a `"field"` key naming the request field at fault when it can be told.

### Key-Value Store

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/kv` | List all KV buckets |
| POST | `/api/kv` | Create a bucket |
| DELETE | `/api/kv/:bucket` | Delete a bucket |
| GET | `/api/kv/:bucket/keys` | List keys in a bucket |
| GET | `/api/kv/:bucket/keys/:key` | Get key value |
| GET | `/api/kv/:bucket/keys/:key/history` | Revisions of a key, newest first: `[{value, revision, operation, created}]`, where `operation` is `PUT`, `DEL` or `PURGE`. `404` for an unknown bucket or key, `400` for a key outside the KV key rule. |
| PUT | `/api/kv/:bucket/keys/:key` | Set key value |
| DELETE | `/api/kv/:bucket/keys/:key` | Delete a key |
| GET | `/api/kv/:bucket/watch` | Watch key changes over SSE (ticket auth; query: `key`) |

### Messages

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/messages/publish` | Publish a message (body: `{subject, data, headers?}`) |
| GET | `/api/messages/subscribe` | Subscribe via SSE (ticket auth; query: `subject`) |
| POST | `/api/messages/request` | Request-reply (body: `{subject, data, headers?, timeout?}`) |
| GET | `/api/messages/subjects` | List active subjects |

---

## Environment Variables Reference

| Variable | Default | Required | Description |
|----------|---------|----------|-------------|
| `PORT` | `3001` | No | Backend HTTP port |
| `BASE_URL` | `http://localhost:3001` | For OAuth2 | Public URL (OAuth2 callbacks) |
| `NATS_URL` | `nats://localhost:4222` | Yes | NATS server address |
| `NATS_USER` | `admin` | No | NATS auth user |
| `NATS_PASS` | _(empty)_ | No | NATS auth password |
| `ADMIN_USER` | `admin` | No | UI login username |
| `ADMIN_PASS` | `admin` | Yes | UI login password |
| `JWT_SECRET` | `change-me-in-production` | Yes | JWT signing key |
| `TRUSTED_PROXIES` | _(empty)_ | No | Proxies allowed to set `X-Forwarded-For` |
| `MAX_UPLOAD_SIZE` | `104857600` | No | Object store upload limit in bytes |
| `SSE_MAX_STREAMS` | `200` | No | Concurrent live streams, all users |
| `SSE_MAX_STREAMS_PER_USER` | `20` | No | Concurrent live streams per user |
| `RATE_LIMIT_RPS` | `20` | No | Per-IP request rate |
| `CORS_ORIGINS` | `*` | No | Allowed CORS origins |
| `ALLOW_INSECURE_DEFAULTS` | `false` | No | Allow default secrets in production |
| `ALLOWED_OAUTH2_USERS` | `*` | With OAuth2 | Emails and `@domain` entries allowed to log in as admin; `*` is refused in production while a provider is enabled |
| `VIEWER_OAUTH2_USERS` | _(empty)_ | No | Emails and `@domain` entries allowed to log in read-only |
| `METRICS_ADDR` | _(empty)_ | No | Separate `host:port` for `/metrics` |
| `METRICS_TOKEN` | _(empty)_ | No | Bearer token for `/metrics`, at least 16 characters |
| `AUDIT_SUBJECT` | _(empty)_ | No | Also publish audit entries to this NATS subject |
| `GOOGLE_CLIENT_ID` | _(empty)_ | No | Google OAuth2 |
| `GOOGLE_CLIENT_SECRET` | _(empty)_ | No | Google OAuth2 |
| `GITHUB_CLIENT_ID` | _(empty)_ | No | GitHub OAuth2 |
| `GITHUB_CLIENT_SECRET` | _(empty)_ | No | GitHub OAuth2 |
| `KEYCLOAK_URL` | _(empty)_ | No | Keycloak base URL |
| `KEYCLOAK_REALM` | `master` | No | Keycloak realm |
| `KEYCLOAK_CLIENT_ID` | _(empty)_ | No | Keycloak client |
| `KEYCLOAK_CLIENT_SECRET` | _(empty)_ | No | Keycloak secret |
| `OIDC_NAME` | `SSO` | No | OIDC display name |
| `OIDC_ISSUER_URL` | _(empty)_ | No | OIDC issuer URL |
| `OIDC_CLIENT_ID` | _(empty)_ | No | OIDC client |
| `OIDC_CLIENT_SECRET` | _(empty)_ | No | OIDC secret |
| `OIDC_SCOPES` | `openid email profile` | No | OIDC scopes |
| `OIDC_TRUST_UNVERIFIED_EMAIL` | `false` | No | Accept OIDC userinfo without an `email_verified` claim |

### Frontend build variables

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_API_URL` | _(empty)_ | Backend origin. Empty means same-origin. |
| `VITE_MESSAGE_TTL_MS` | `300000` | How long received messages are kept in the browser. `0` keeps them until the 1000-message cap evicts them. |
