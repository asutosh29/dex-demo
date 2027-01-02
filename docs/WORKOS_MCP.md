# WorkOS MCP OAuth

DEX can act as an MCP resource server while WorkOS AuthKit (Standalone Connect) is the OAuth authorization server. DEX keeps Google sign-in and all collection permissions; WorkOS handles OAuth discovery, client registration, PKCE, consent, and token issuance.

## How the flow works

```text
MCP client (Claude.ai / ChatGPT)
  → POST /mcp without a token
  → 401 with WWW-Authenticate: resource_metadata=/.well-known/oauth-protected-resource/mcp
  → client reads metadata, finds the WorkOS issuer, starts OAuth with PKCE
  → WorkOS redirects the browser to DEX's Login URI: <FRONTEND_URL>/connect/mcp?external_auth_id=…
  → DEX signs the user in with Google (existing Better Auth session)
  → user picks collections and scopes on /connect/mcp
  → DEX calls WorkOS /authkit/oauth2/complete with a single consent option whose
    value is a signed claim (v3|<grant-id>) pointing at the stored grant
  → WorkOS shows its consent screen, issues tokens carrying urn:dex:mcp:grant
  → client calls /mcp with Authorization: Bearer <token>
  → DEX verifies the WorkOS JWT, loads the grant, re-checks live membership/role,
    and registers only the tools allowed by the granted scopes
```

DEX is the source of truth for access. WorkOS tokens only carry the grant ID and a few standard claims; the actual collection/scope rows live in `mcp_oauth_grants` and `mcp_oauth_grant_collections` and are re-evaluated on every request.

## Environment variables

Set all three together on the server. Leaving all three unset disables OAuth for MCP; API-key MCP access keeps working.

| Variable           | Value                                                                                                                 |
| ------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `WORKOS_API_KEY`   | WorkOS secret key. Production only accepts `sk_live_…`; local/staging may use `sk_test_…`.                            |
| `WORKOS_ISSUER`    | AuthKit environment issuer URL, e.g. `https://<environment>.authkit.app` (HTTPS origin, no path).                     |
| `MCP_RESOURCE_URL` | Public HTTPS URL of this server's MCP endpoint, e.g. `https://apidex.sdslabs.co/mcp`. Must match the JWT `aud` claim. |

`BACKEND_URL` and `FRONTEND_URL` must also be the public HTTPS URLs. The Login URI is derived from `FRONTEND_URL`, and the browser cookie for the connect handoff is scoped to `BACKEND_URL`.

## WorkOS dashboard setup

Do this in each WorkOS environment (staging/local and production):

1. **Create an environment and API key.** Use a staging environment with a `sk_test_` key for local development and a production environment with a `sk_live_` key for production. Copy the environment's AuthKit issuer into `WORKOS_ISSUER`.
2. **Enable MCP client registration.** Under _Connect_ → _Configuration_, enable **Client ID Metadata Document** (CIMD). Keep **Dynamic Client Registration** enabled too if you need older MCP clients; CIMD lets newer clients reuse one application per metadata document URL.
3. **Register the MCP resource.** Add the exact `MCP_RESOURCE_URL` value as a **Resource Indicator**. Set it as the **default** Resource Indicator so clients that omit the `resource` parameter still receive tokens with the right `aud`.
4. **Set the Login URI.** Under _Connect_ → _Configuration_, set **Login URI** to `<FRONTEND_URL>/connect/mcp`, e.g. `https://dex.sdslabs.co/connect/mcp` (HTTPS is required in production; `http://localhost:5173/connect/mcp` is fine for local development). AuthKit redirects there with `external_auth_id`; DEX handles that parameter and returns the browser to AuthKit after completion.
5. **Verify the issuer metadata.** `https://<issuer>/.well-known/oauth-authorization-server` should advertise the authorize/token endpoints and CIMD support (`client_id_metadata_document_supported: true`). DEX's protected-resource metadata at `https://<api-host>/.well-known/oauth-protected-resource/mcp` advertises the resource and issuer automatically once the env vars are set.

No DEX database seed is needed for OAuth configuration.

## Production rollout

1. **Apply migrations.** The server deploy workflow runs `pnpm db:migrate` before building and pushing the new image; for a manual rollout, run `pnpm db:migrate` or dispatch the `Migrate Database` GitHub workflow first. Migrations `0018` and `0019` add the OAuth grant/handoff tables; `0019` drops the earlier pilot-only `mcp_created_roots` table. Run migrations before sending OAuth traffic to the new server.
2. **Set server env.** Add `WORKOS_API_KEY` (`sk_live_…`), `WORKOS_ISSUER`, and `MCP_RESOURCE_URL` to the production server's environment, along with the production `BACKEND_URL` and `FRONTEND_URL`. Complete the WorkOS dashboard steps above.
3. **Deploy server and web.** The web build contains `/connect/mcp` and the scope picker; the server exposes `/mcp`, `/api/mcp/connect`, and the protected-resource metadata.
4. **Smoke-check without secrets.**
   - `GET https://<api-host>/.well-known/oauth-protected-resource/mcp` returns `resource` equal to `MCP_RESOURCE_URL` and `authorization_servers: ["<WORKOS_ISSUER>"]`.
   - `POST https://<api-host>/mcp` without auth returns `401` with `WWW-Authenticate: Bearer resource_metadata="https://<api-host>/.well-known/oauth-protected-resource/mcp"`.
   - `GET https://<frontend-host>/connect/mcp` loads the connection page (it will show an expired-connection message without an `external_auth_id`, which is expected).
5. **Live-test from MCP clients.** Connect from Claude.ai and ChatGPT. Verify:
   - read-only scopes expose only the selected read tools;
   - write scopes are off by default, must be opted into per collection, and `add_item_to_collection` / `create_collection` work only where granted;
   - a collection where the user is not an owner/admin cannot be granted; removing membership or changing a role takes effect on the next call;
   - a new top-level collection is only available when the connect page toggle and `collections:write` are both selected;
   - Settings → MCP lists the connection and **Disconnect** revokes it immediately (the next `/mcp` request returns `401`, even with an unexpired WorkOS token).
6. **Production key guard.** In `NODE_ENV=production`, `getWorkosMcpConfig()` refuses a `sk_test_` key and logs an error, disabling OAuth MCP rather than silently accepting a staging key.

## Security notes

- **Token verification:** `/mcp` verifies the WorkOS JWT signature via the issuer JWKS, checks `iss`, `aud`, `exp`, `sub`, and `sid`, rejects agent tokens (`sub_profile: "ai_agent"`), and requires the DEX grant claim.
- **Live re-checks:** every request loads the stored grant, filters out collections the user can no longer grant (removed membership or non-grantable shared role), and checks live roles for writes. Revoked membership takes effect immediately even though the WorkOS access token is still cryptographically valid.
- **Fail closed:** an OAuth actor has no inherent collection scope. Each OAuth tool call must pass the roots granted for that tool's scope; a missing filter sees nothing. Tools are registered only for scopes that have at least one granted root.
- **Scope separation:** `items:search`, `items:read`, `collections:read`, `items:write`, and `collections:write` are stored per collection. `create_collection` also requires the explicit `allow_root_create` flag for new top-level collections.
- **No secrets in logs or responses:** logs record status/path names and validation failures, never WorkOS API keys, bearer tokens, `external_auth_id`, or raw completion responses. API keys and bearer tokens are never logged.
- **Token lifetime and revocation:** WorkOS access tokens are short-lived (typically five minutes) and clients refresh them. Removing a DEX collection membership or suspending the DEX account revokes access on the next request. Users can disconnect a v3 connection in Settings → MCP, which marks the grant revoked in DEX and rejects refreshed tokens immediately. To also remove the authorization in WorkOS, delete the user's authorization for that application in WorkOS (_user authorized applications_ → delete authorization); WorkOS token revocation is described in the [WorkOS MCP docs](https://workos.com/docs/authkit/mcp#revoking-access). Legacy `v2` grants are not listed in Settings; reconnect the client to create a revocable `v3` grant (or remove the WorkOS authorization).
- **Degraded enrichment:** saving a link still works with page metadata when the AI enrichment provider fails, so OAuth writes do not depend on external model availability.

## Troubleshooting

- **OAuth links return 404 or auth is rejected:** confirm all three WorkOS env vars are present and valid. Partial configuration logs a warning and disables OAuth.
- **Clients discover the wrong audience:** register `MCP_RESOURCE_URL` as a Resource Indicator and set it as default in WorkOS; the JWT `aud` must match exactly.
- **Consent/redirect error from WorkOS:** check the Login URI is exactly `<FRONTEND_URL>/connect/mcp`, use HTTPS in production, and keep the same browser/profile for the whole flow. The connection handoff expires after five minutes and is consumed once.
- **Google sign-in returns to the dashboard instead of the picker:** verify `FRONTEND_URL` matches the browser origin and `BACKEND_URL` is the public API origin used by the web app's `VITE_BACKEND_URL`.
- **A write tool is missing after connecting:** scopes are per collection; reconnect and grant `items:write` or `collections:write` on a root. For top-level creation, also enable the root-creation toggle. Existing legacy `v2` read-only tokens must reconnect.
