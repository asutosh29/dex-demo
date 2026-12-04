import { createRemoteJWKSet, jwtVerify } from "jose";
import {
  findActiveMcpPilotUser,
  getWorkosMcpPilot,
} from "~/lib/workos-mcp-pilot";
import type { ScopedReadActor } from "~/services/dex/actor";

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
      payload.sub !== pilot.userId ||
      typeof payload.sid !== "string" ||
      !payload.sid ||
      payload.sub_profile === "ai_agent"
    ) {
      return null;
    }
  } catch {
    return null;
  }

  const activeUser = await findActiveMcpPilotUser(pilot.userId);
  return activeUser
    ? { type: "oauth", userId: activeUser.id, collectionId: pilot.collectionId }
    : null;
}
