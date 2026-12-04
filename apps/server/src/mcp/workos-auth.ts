import { createRemoteJWKSet, jwtVerify } from "jose";
import { and, eq } from "drizzle-orm";
import { db } from "~/db/client";
import { mcpCreatedRoots } from "~/db/schema";
import { findActiveUser, getWorkosMcpPilot } from "~/lib/workos-mcp-pilot";
import type { ScopedActor } from "~/services/dex/actor";
import { McpScope, McpScopes } from "./scopes";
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
): Promise<ScopedActor | null> {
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

    const connection = { issuer: pilot.issuer, consentId: payload.sid };
    // A root created through this consent can use its existing capabilities.
    // It never grants access to pre-existing roots or to another connection.
    const createdRoots = grant.collections.some((row) =>
      row.scopes.includes(McpScope.COLLECTIONS_WRITE),
    )
      ? await db
          .select({ id: mcpCreatedRoots.collectionId })
          .from(mcpCreatedRoots)
          .where(
            and(
              eq(mcpCreatedRoots.userId, activeUser.id),
              eq(mcpCreatedRoots.issuer, connection.issuer),
              eq(mcpCreatedRoots.consentId, connection.consentId),
            ),
          )
      : [];

    const rootsByScope: Record<string, string[]> = {};
    for (const scope of McpScopes) {
      rootsByScope[scope.id] = grant.collections
        .filter((row) => row.scopes.includes(scope.id))
        .map((row) => row.collectionId);
      if (rootsByScope[scope.id].length > 0) {
        rootsByScope[scope.id] = [
          ...new Set([
            ...rootsByScope[scope.id],
            ...createdRoots.map(({ id }) => id),
          ]),
        ];
      }
    }
    if (!McpScopes.some((scope) => rootsByScope[scope.id].length > 0)) {
      return null;
    }

    return {
      type: "oauth",
      userId: activeUser.id,
      connection,
      rootsByScope,
    };
  } catch {
    return null;
  }
}
