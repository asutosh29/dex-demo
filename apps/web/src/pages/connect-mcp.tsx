import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { z } from "zod";
import { Button } from "@repo/ui/components/ui/button";
import { Badge } from "@repo/ui/components/ui/badge";
import { Checkbox } from "@repo/ui/components/ui/checkbox";
import { Input } from "@repo/ui/components/ui/input";
import { ScrollArea } from "@repo/ui/components/ui/scroll-area";
import { Search } from "@repo/ui/icons";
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
type Selection = Record<string, string[]>;

const expired = "Start the connection again from your MCP client.";

function submitConnection(body: {
  externalAuthId?: string;
  collections?: Array<{ id: string; scopes: string[] }>;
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
  const [selection, setSelection] = useState<Selection>({});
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
    const allScopes = parsed.data.scopes.map((scope) => scope.id);
    const initial: Selection = {};
    for (const collection of parsed.data.collections) {
      if (collection.canGrant) initial[collection.id] = allScopes;
    }
    setSelection(initial);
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

  const allScopeIds = useMemo(
    () => options?.scopes.map((scope) => scope.id) ?? [],
    [options],
  );
  const grantable = useMemo(
    () =>
      options?.collections.filter((collection) => collection.canGrant) ?? [],
    [options],
  );
  const selectedRows = useMemo(
    () =>
      Object.entries(selection).filter(
        ([, scopes]) => scopes.length > 0,
      ) as Array<[string, string[]]>,
    [selection],
  );
  const allSelected =
    grantable.length > 0 &&
    grantable.every((collection) => {
      const scopes = selection[collection.id] ?? [];
      return allScopeIds.length > 0 && scopes.length === allScopeIds.length;
    });

  function setRow(collectionId: string, scopes: string[]) {
    setSelection((current) => {
      // Keep canonical scope order so the request is stable.
      const ordered = allScopeIds.filter((id) => scopes.includes(id));
      return { ...current, [collectionId]: ordered };
    });
  }

  function toggleCell(collectionId: string, scopeId: string) {
    const current = selection[collectionId] ?? [];
    setRow(
      collectionId,
      current.includes(scopeId)
        ? current.filter((id) => id !== scopeId)
        : [...current, scopeId],
    );
  }

  function toggleRow(collectionId: string) {
    const current = selection[collectionId] ?? [];
    setRow(
      collectionId,
      current.length === allScopeIds.length ? [] : allScopeIds,
    );
  }

  function applyAll() {
    const next: Selection = {};
    for (const collection of grantable) next[collection.id] = allScopeIds;
    setSelection(next);
  }

  function clearAll() {
    setSelection({});
  }

  async function submit() {
    if (selectedRows.length === 0) return;
    setPhase("submitting");
    setError("");
    try {
      const res = await submitConnection({
        collections: selectedRows.map(([id, scopes]) => ({ id, scopes })),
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
    <main className="mx-auto flex min-h-screen w-full max-w-4xl flex-col justify-center gap-6 px-6 py-10">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Connect to DEX</h1>
        <p className="text-sm text-muted-foreground">
          Choose what this MCP client can read, collection by collection. DEX
          only gives it the permissions you check.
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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Signed in as{" "}
              <span className="font-medium">{options.user.email}</span>
            </p>
            <div className="flex items-center gap-2">
              <Badge variant="secondary" className="text-xs">
                Read-only
              </Badge>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={phase === "submitting"}
                onClick={allSelected ? clearAll : applyAll}
              >
                {allSelected ? "Clear all" : "Apply to all"}
              </Button>
            </div>
          </div>

          <div className="relative">
            <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search collections..."
              value={searchQuery}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                setSearchQuery(event.target.value)
              }
              className="pl-9"
            />
          </div>

          <div className="overflow-x-auto rounded-lg border">
            <div className="min-w-[640px]">
              <div className="grid grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))] border-b bg-muted/40">
                <div className="px-3 py-2 text-sm font-medium">Collection</div>
                {options.scopes.map((scope) => (
                  <div
                    key={scope.id}
                    className="px-3 py-2 text-center text-sm font-medium"
                    title={scope.description}
                  >
                    {scope.label}
                  </div>
                ))}
              </div>
              <ScrollArea className="h-72">
                {filteredCollections.length === 0 ? (
                  <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                    No collections found
                  </p>
                ) : (
                  filteredCollections.map((collection) => {
                    const scopes = selection[collection.id] ?? [];
                    const disabled = !collection.canGrant;
                    return (
                      <div
                        key={collection.id}
                        className={`grid grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))] items-center border-b last:border-b-0 ${
                          disabled ? "opacity-50" : ""
                        }`}
                      >
                        <label
                          className={`flex items-center gap-3 px-3 py-2.5 ${
                            disabled
                              ? "cursor-not-allowed"
                              : "cursor-pointer hover:bg-muted/40"
                          }`}
                        >
                          <Checkbox
                            checked={!disabled && scopes.length > 0}
                            disabled={disabled}
                            onCheckedChange={() => toggleRow(collection.id)}
                          />
                          <span className="min-w-0">
                            <span className="flex items-center gap-2">
                              <span className="truncate text-sm font-medium">
                                {collection.title}
                              </span>
                              {collection.isShared ? (
                                <Badge variant="outline" className="text-xs">
                                  Shared
                                </Badge>
                              ) : null}
                            </span>
                            {disabled ? (
                              <span className="block text-xs text-muted-foreground">
                                Admin or owner access required
                              </span>
                            ) : null}
                          </span>
                        </label>
                        {options.scopes.map((scope) => (
                          <div
                            key={scope.id}
                            className="flex justify-center px-3 py-2.5"
                          >
                            <Checkbox
                              checked={scopes.includes(scope.id)}
                              disabled={disabled}
                              onCheckedChange={() =>
                                toggleCell(collection.id, scope.id)
                              }
                              aria-label={`${collection.title}: ${scope.label}`}
                            />
                          </div>
                        ))}
                      </div>
                    );
                  })
                )}
              </ScrollArea>
            </div>
          </div>

          <ul className="space-y-1 text-xs text-muted-foreground">
            {options.scopes.map((scope) => (
              <li key={scope.id}>
                <span className="font-medium text-foreground">
                  {scope.label}:
                </span>{" "}
                {scope.description}
              </li>
            ))}
          </ul>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              {selectedRows.length} collection
              {selectedRows.length === 1 ? "" : "s"} selected
            </p>
            <Button
              onClick={submit}
              disabled={phase === "submitting" || selectedRows.length === 0}
            >
              {phase === "submitting" ? "Connecting…" : "Continue to WorkOS"}
            </Button>
          </div>
        </>
      ) : null}
    </main>
  );
}
