import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { z } from "zod";
import { Button } from "@repo/ui/components/ui/button";
import { Badge } from "@repo/ui/components/ui/badge";
import { Checkbox } from "@repo/ui/components/ui/checkbox";
import { Input } from "@repo/ui/components/ui/input";
import { ScrollArea } from "@repo/ui/components/ui/scroll-area";
import { Lock, Search } from "@repo/ui/icons";
import { authClient } from "~/lib/auth-client";
import { backendUrl } from "~/lib/backend-url";

const completionSchema = z.object({
  redirectUri: z.string().url().startsWith("https://"),
});
const optionsSchema = z.object({
  user: z.object({ email: z.string() }),
  collections: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      role: z.enum(["member", "admin", "owner"]),
      isShared: z.boolean(),
      canGrant: z.boolean(),
    }),
  ),
  scopes: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      description: z.string(),
    }),
  ),
});
type Options = z.infer<typeof optionsSchema>;
type Phase = "starting" | "picker" | "submitting" | "error";

const expired = "Start the connection again from your MCP client.";

function submitConnection(body: {
  externalAuthId?: string;
  collections?: string[];
  scopes?: string[];
}) {
  return fetch(backendUrl("/api/mcp/connect"), {
    method: "POST",
    credentials: "include",
    referrerPolicy: "no-referrer",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function signInWithGoogle() {
  const { error } = await authClient.signIn.social({
    provider: "google",
    callbackURL: new URL("/connect/mcp?resume=1", window.location.origin).href,
    errorCallbackURL: new URL(
      "/connect/mcp?error=google",
      window.location.origin,
    ).href,
    requestSignUp: false,
  });
  if (error) throw new Error("Google sign-in failed. " + expired);
}

export default function ConnectMcp() {
  const [params] = useSearchParams();
  const [externalAuthId] = useState(() => params.get("external_auth_id"));
  const resume = params.get("resume") === "1";
  const started = useRef(false);
  const [phase, setPhase] = useState<Phase>("starting");
  const [options, setOptions] = useState<Options | null>(null);
  const [selectedCollections, setSelectedCollections] = useState<string[]>([]);
  const [selectedScopes, setSelectedScopes] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [error, setError] = useState(
    params.has("error") ? "Google sign-in failed. " + expired : "",
  );

  async function loadOptions(allowSignIn: boolean) {
    const res = await fetch(backendUrl("/api/mcp/connect"), {
      credentials: "include",
      referrerPolicy: "no-referrer",
    });
    if (res.status === 401) {
      if (allowSignIn) {
        await signInWithGoogle();
        return;
      }
      throw new Error("Sign in to continue.");
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      throw new Error(body?.error ?? expired);
    }
    const parsed = optionsSchema.safeParse(await res.json().catch(() => null));
    if (!parsed.success) throw new Error(expired);
    setOptions(parsed.data);
    setSelectedCollections(
      parsed.data.collections
        .filter((collection) => collection.canGrant)
        .map((collection) => collection.id),
    );
    setSelectedScopes(parsed.data.scopes.map((scope) => scope.id));
    setPhase("picker");
  }

  async function start() {
    if (!externalAuthId) return;
    setPhase("starting");
    setError("");
    try {
      const res = await submitConnection({ externalAuthId });
      if (!res.ok) throw new Error(expired);
      await loadOptions(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : expired);
      setPhase("error");
    }
  }

  useEffect(() => {
    if (externalAuthId) {
      window.history.replaceState(window.history.state, "", "/connect/mcp");
    }
    if (started.current) return;
    started.current = true;

    if (externalAuthId) {
      void start();
    } else if (resume) {
      void loadOptions(true).catch((cause: Error) => {
        setError(cause.message);
        setPhase("error");
      });
    } else {
      setPhase("error");
      setError(expired);
    }
    // Run once for the URL WorkOS handed us.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredCollections = useMemo(() => {
    if (!options) return [];
    return options.collections.filter((collection) =>
      collection.title.toLowerCase().includes(searchQuery.toLowerCase()),
    );
  }, [options, searchQuery]);

  const grantable = useMemo(
    () =>
      options?.collections.filter((collection) => collection.canGrant) ?? [],
    [options],
  );
  const allSelected =
    grantable.length > 0 &&
    grantable.every((collection) =>
      selectedCollections.includes(collection.id),
    );

  function toggleCollection(id: string) {
    setSelectedCollections((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id],
    );
  }

  function toggleScope(id: string) {
    setSelectedScopes((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id],
    );
  }

  async function submit() {
    if (selectedCollections.length === 0 || selectedScopes.length === 0) return;
    setPhase("submitting");
    setError("");
    try {
      const res = await submitConnection({
        collections: selectedCollections,
        scopes: selectedScopes,
      });
      if (res.status === 401) {
        await signInWithGoogle();
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error ?? expired);
      }
      const completion = completionSchema.safeParse(
        await res.json().catch(() => null),
      );
      if (!completion.success) throw new Error(expired);
      window.location.assign(completion.data.redirectUri);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : expired);
      setPhase("picker");
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-center gap-6 px-6 py-10">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Connect to DEX</h1>
        <p className="text-sm text-muted-foreground">
          Choose what this MCP client can read. DEX only gives it access to the
          collections and permissions you select.
        </p>
      </header>

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
        >
          {error}
        </p>
      ) : null}

      {phase === "starting" ? (
        <p role="status" className="text-sm text-muted-foreground">
          Preparing your connection…
        </p>
      ) : null}

      {phase === "error" ? null : (phase === "picker" ||
          phase === "submitting") &&
        options ? (
        <>
          <p className="text-sm text-muted-foreground">
            Signed in as{" "}
            <span className="font-medium">{options.user.email}</span>
          </p>

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">Collections</h2>
                <p className="text-xs text-muted-foreground">
                  {selectedCollections.length} selected
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={phase === "submitting"}
                onClick={() =>
                  setSelectedCollections(
                    allSelected
                      ? []
                      : grantable.map((collection) => collection.id),
                  )
                }
              >
                {allSelected ? "Clear" : "Select all"}
              </Button>
            </div>

            <div className="rounded-lg border">
              <div className="relative border-b">
                <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search collections..."
                  value={searchQuery}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    setSearchQuery(event.target.value)
                  }
                  className="border-0 pl-9"
                />
              </div>
              <ScrollArea className="h-60">
                <div className="space-y-1 p-2">
                  {filteredCollections.length === 0 ? (
                    <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                      No collections found
                    </p>
                  ) : (
                    filteredCollections.map((collection) => {
                      const disabled = !collection.canGrant;
                      return (
                        <label
                          key={collection.id}
                          className={`flex items-center gap-3 rounded-lg p-3 transition-colors ${
                            disabled
                              ? "cursor-not-allowed opacity-50"
                              : "cursor-pointer hover:bg-muted/50"
                          }`}
                        >
                          <Checkbox
                            checked={selectedCollections.includes(
                              collection.id,
                            )}
                            disabled={disabled}
                            onCheckedChange={() =>
                              toggleCollection(collection.id)
                            }
                          />
                          <span className="flex-1">
                            <span className="flex items-center gap-2">
                              <span className="text-sm font-medium">
                                {collection.title}
                              </span>
                              {collection.isShared ? (
                                <Badge variant="outline" className="text-xs">
                                  Shared
                                </Badge>
                              ) : null}
                            </span>
                            {disabled ? (
                              <span className="text-xs text-muted-foreground">
                                You need admin or owner access to grant this
                                collection
                              </span>
                            ) : null}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </ScrollArea>
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <h2 className="font-semibold">Permissions</h2>
              <Badge variant="secondary" className="text-xs">
                Read-only
              </Badge>
            </div>
            <div className="space-y-2">
              {options.scopes.map((scope) => (
                <label
                  key={scope.id}
                  className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/50"
                >
                  <Checkbox
                    className="mt-0.5"
                    checked={selectedScopes.includes(scope.id)}
                    onCheckedChange={() => toggleScope(scope.id)}
                  />
                  <span className="space-y-0.5">
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <Lock className="h-3.5 w-3.5" />
                      {scope.label}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {scope.description}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </section>

          <Button
            onClick={submit}
            disabled={
              phase === "submitting" ||
              selectedCollections.length === 0 ||
              selectedScopes.length === 0
            }
          >
            {phase === "submitting" ? "Connecting…" : "Continue to WorkOS"}
          </Button>
        </>
      ) : null}
    </main>
  );
}
