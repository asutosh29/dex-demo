import { and, eq } from "drizzle-orm";
import { db } from "~/db/client";
import { user } from "~/db/schema";
import { env } from "./env";
import { logger } from "./logger";

type WorkosMcpPilot = {
  apiKey: string;
  issuer: string;
  resource: string;
};

function normalizeIssuer(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

function normalizeResource(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (
      url.protocol !== "https:" ||
      !url.pathname.replace(/\/$/, "").endsWith("/mcp")
    ) {
      return null;
    }
    url.hash = "";
    url.search = "";
    const normalized = url.href.replace(/\/$/, "");
    return normalized.endsWith("/mcp") ? normalized : null;
  } catch {
    return null;
  }
}

export function getWorkosMcpPilot(): WorkosMcpPilot | undefined {
  const {
    WORKOS_API_KEY: apiKey,
    WORKOS_ISSUER: rawIssuer,
    MCP_RESOURCE_URL: rawResource,
  } = env;

  const configured = [apiKey, rawIssuer, rawResource].filter(Boolean).length;
  if (configured > 0 && configured < 3) {
    logger.warn(
      "WorkOS MCP pilot requires WORKOS_API_KEY, WORKOS_ISSUER, and MCP_RESOURCE_URL together; OAuth MCP is disabled",
    );
  }

  if (!apiKey?.startsWith("sk_") || !rawIssuer || !rawResource) {
    return undefined;
  }

  const issuer = normalizeIssuer(rawIssuer.replace(/\/+$/, "") || rawIssuer);
  const resource = normalizeResource(rawResource);
  if (!issuer || !resource) {
    logger.warn(
      "WorkOS MCP pilot env failed validation (HTTPS issuer, HTTPS resource path ending in /mcp); OAuth MCP is disabled",
    );
    return undefined;
  }

  return { apiKey, issuer, resource };
}

/** The signed-in DEX user, only when their account is active. */
export async function findActiveUser(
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

export function workosConnectCallbackMatches(callbackURL: string): boolean {
  try {
    const url = new URL(callbackURL);
    const allowed = new URL(env.FRONTEND_URL);
    return (
      url.origin === allowed.origin &&
      url.pathname === "/connect/mcp" &&
      url.searchParams.get("resume") === "1"
    );
  } catch {
    return false;
  }
}
