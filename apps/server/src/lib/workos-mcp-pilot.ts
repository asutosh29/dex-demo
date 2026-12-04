import { and, eq } from "drizzle-orm";
import { db } from "~/db/client";
import { user } from "~/db/schema";
import { env } from "./env";

type WorkosMcpPilot = {
  apiKey: string;
  issuer: string;
  resource: string;
  userId: string;
  collectionId: string;
};

export function getWorkosMcpPilot(): WorkosMcpPilot | undefined {
  const {
    WORKOS_API_KEY: apiKey,
    WORKOS_ISSUER: issuer,
    MCP_RESOURCE_URL: resource,
    MCP_DEMO_USER_ID: userId,
    MCP_DEMO_COLLECTION_ID: collectionId,
  } = env;
  if (
    !apiKey?.startsWith("sk_test_") ||
    !issuer ||
    !resource ||
    !userId ||
    !collectionId
  ) {
    return undefined;
  }

  const issuerUrl = new URL(issuer);
  const resourceUrl = new URL(resource);
  if (
    issuerUrl.protocol !== "https:" ||
    (issuer !== issuerUrl.origin && issuer !== `${issuerUrl.origin}/`) ||
    resourceUrl.protocol !== "https:" ||
    resource !== `${resourceUrl.origin}/mcp`
  ) {
    return undefined;
  }
  return { apiKey, issuer, resource, userId, collectionId };
}

export async function findActiveMcpPilotUser(
  userId: string,
): Promise<Pick<typeof user.$inferSelect, "id" | "email"> | undefined> {
  const [activeUser] = await db
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(and(eq(user.id, userId), eq(user.status, "active")))
    .limit(1);
  return activeUser;
}

export function workosConnectCallbackUrl(): string {
  return new URL("/connect/mcp?resume=1", env.FRONTEND_URL).href;
}
