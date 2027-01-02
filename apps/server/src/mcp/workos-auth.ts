import { createRemoteJWKSet, jwtVerify } from "jose";
import { findActiveUser, getWorkosMcpConfig } from "~/lib/workos-mcp";
import { logger } from "~/lib/logger";
import type { ScopedActor } from "~/services/dex/actor";
import { McpScopes } from "./scopes";
import {
  decodeWorkosGrantClaim,
  filterAccessibleGrant,
  listWorkosUserCollections,
  workosGrantClaim,
} from "./workos-consent";
import {
  bindGrantConsent,
  effectiveGrantCollections,
  loadStoredGrant,
  rootsByScopeFromCollections,
} from "./workos-grant-store";

type WorkosMcpConfig = NonNullable<ReturnType<typeof getWorkosMcpConfig>>;
let signingKeys: ReturnType<typeof createRemoteJWKSet> | undefined;
let signingKeyIssuer: string | undefined;

export async function validateWorkosBearer(
  token: string,
  config: WorkosMcpConfig,
): Promise<ScopedActor | null> {
  if (!signingKeys || signingKeyIssuer !== config.issuer) {
    signingKeys = createRemoteJWKSet(new URL("/oauth2/jwks", config.issuer));
    signingKeyIssuer = config.issuer;
  }

  try {
    const { payload } = await jwtVerify(token, signingKeys, {
      issuer: config.issuer,
      audience: config.resource,
      requiredClaims: ["exp", "sub", "sid"],
    });
    if (
      typeof payload.sub !== "string" ||
      !payload.sub ||
      typeof payload.sid !== "string" ||
      !payload.sid ||
      payload.sub_profile === "ai_agent"
    ) {
      return null;
    }

    const activeUser = await findActiveUser(payload.sub);
    if (!activeUser) return null;

    const claim = decodeWorkosGrantClaim(payload[workosGrantClaim]);
    if (!claim) return null;

    let collections;
    let grantId: string;
    let allowRootCreate = false;

    if (claim.kind === "v3") {
      const stored = await loadStoredGrant(
        claim.grantId,
        activeUser.id,
        config.issuer,
      );
      if (!stored) return null;
      grantId = stored.id;
      allowRootCreate = stored.allowRootCreate;
      if (!stored.consentId) {
        await bindGrantConsent(
          stored.id,
          activeUser.id,
          config.issuer,
          payload.sid,
        );
      }
      collections = await effectiveGrantCollections(grantId, activeUser.id);
    } else {
      const accessible = filterAccessibleGrant(
        await listWorkosUserCollections(activeUser.id),
        claim.grant,
      );
      if (!accessible) return null;
      collections = accessible.collections;
      grantId = payload.sid;
    }

    const rootsByScope = rootsByScopeFromCollections(collections);
    if (!McpScopes.some((scope) => (rootsByScope[scope.id]?.length ?? 0) > 0)) {
      return null;
    }

    return {
      type: "oauth",
      userId: activeUser.id,
      connection: {
        issuer: config.issuer,
        consentId: payload.sid,
        grantId,
      },
      allowRootCreate,
      rootsByScope,
    };
  } catch (error) {
    logger.warn({ err: error }, "WorkOS bearer validation failed");
    return null;
  }
}
