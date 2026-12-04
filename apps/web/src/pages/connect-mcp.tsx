import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { z } from "zod";
import { Button } from "@repo/ui/components/ui/button";
import { authClient } from "~/lib/auth-client";
import { backendUrl } from "~/lib/backend-url";

const completionSchema = z.object({
  redirectUri: z.string().url().startsWith("https://"),
});
const expired = "Start the connection again from your MCP client.";

function submitConnection(body: { externalAuthId?: string } = {}) {
  return fetch(backendUrl("/api/mcp/connect"), {
    method: "POST",
    credentials: "include",
    referrerPolicy: "no-referrer",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function continueToWorkos(signIn: boolean) {
  const res = await submitConnection();
  if (res.status === 401 && signIn) {
    const { error } = await authClient.signIn.social({
      provider: "google",
      callbackURL: new URL("/connect/mcp?resume=1", window.location.origin)
        .href,
      errorCallbackURL: new URL(
        "/connect/mcp?error=google",
        window.location.origin,
      ).href,
      requestSignUp: false,
    });
    if (!error) return;
    throw new Error("Google sign-in failed. " + expired);
  }
  if (res.status === 403)
    throw new Error("Sign in with the configured DEX demo account.");
  if (!res.ok) throw new Error(expired);
  const completion = completionSchema.safeParse(
    await res.json().catch(() => null),
  );
  if (!completion.success) throw new Error(expired);
  window.location.assign(completion.data.redirectUri);
}

export default function ConnectMcp() {
  const [params] = useSearchParams();
  const [externalAuthId] = useState(() => params.get("external_auth_id"));
  const resume = params.get("resume") === "1";
  const resumed = useRef(false);
  const [error, setError] = useState(
    params.has("error") ? "Google sign-in failed. " + expired : "",
  );
  const [busy, setBusy] = useState(resume);

  useEffect(() => {
    if (externalAuthId)
      window.history.replaceState(window.history.state, "", "/connect/mcp");
    if (!resume || resumed.current) return;

    resumed.current = true;
    void continueToWorkos(false).catch((error: Error) => {
      setError(error.message);
      setBusy(false);
    });
  }, [externalAuthId, resume]);

  async function start() {
    if (!externalAuthId) return;
    setBusy(true);
    setError("");
    try {
      const res = await submitConnection({ externalAuthId });
      if (!res.ok) throw new Error(expired);
      await continueToWorkos(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : expired);
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-semibold">Connect to DEX</h1>
      {error ? <p role="alert">{error}</p> : null}
      {externalAuthId ? (
        <Button onClick={start} disabled={busy}>
          {busy ? "Connecting…" : "Continue"}
        </Button>
      ) : busy ? (
        <p role="status">Continuing to WorkOS…</p>
      ) : error ? null : (
        <p>{expired}</p>
      )}
    </main>
  );
}
