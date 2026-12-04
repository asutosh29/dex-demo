import { createRemoteJWKSet, jwtVerify } from "jose";
import { findActiveUser, getWorkosMcpPilot } from "~/lib/workos-mcp-pilot";
import type { ScopedReadActor } from "~/services/dex/actor";
import { McpReadScopes } from "./scopes";
import {
  decodeWorkosGrant,
  listWorkosUserCollections,
  workosGrantClaim,
  workosGrantIsAccessible,
} from "./workos-consent";

type Pilot = NonNullable<ReturnType<typeof getWorkosMcpPilot>>;
let signingKeys: ReturnType<typeof createRemoteJWKSet> | undefined;
let signingKeyIssuer: string | undefined;

export async function validateWorkosBearer(
  token: string,
  pilot: Pilot,
): Promise<ScopedReadActor | null> {
  if (!signingKeys || signingKeyIssuer !== pilot.issuer) {
    signingKeys = createRemoteJWKSet(new URL("/oauth2/jwks", pilot.issuer));
    signingKeyIssuer = pilot.issuer;
  }

  try {
    const { payload } = await jwtVerify(token, signingKeys, {
      issuer: pilot.issuer,
      audience: pilot.resource,
      requiredClaims: ["exp", "sub", "sid"],
    });
    // WorkOS uses sid for user consent and sub for the Standalone external ID.
    if (
      typeof payload.sub !== "string" ||
      !payload.sub ||
      typeof payload.sid !== "string" ||
      !payload.sid ||
      payload.sub_profile === "ai_agent"
    ) {
      return null;
    }

    const grant = decodeWorkosGrant(payload[workosGrantClaim]);
    const activeUser = await findActiveUser(payload.sub);
    if (!grant || !activeUser) return null;

    const collections = await listWorkosUserCollections(activeUser.id);
    if (!workosGrantIsAccessible(collections, grant)) return null;

    const rootsByScope: Record<string, string[]> = {};
    for (const scope of McpReadScopes) {
      rootsByScope[scope.id] = grant.collections
        .filter((row) => row.scopes.includes(scope.id))
        .map((row) => row.collectionId);
    }
    if (!McpReadScopes.some((scope) => rootsByScope[scope.id].length > 0)) {
      return null;
    }

    return {
      type: "oauth",
      userId: activeUser.id,
      rootsByScope,
    };
  } catch {
    return null;
  }
}
