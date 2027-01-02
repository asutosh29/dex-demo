import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { z } from "zod";
import { Button } from "@repo/ui/components/ui/button";
import { Badge } from "@repo/ui/components/ui/badge";
import { Checkbox } from "@repo/ui/components/ui/checkbox";
import { Input } from "@repo/ui/components/ui/input";
import { Label } from "@repo/ui/components/ui/label";
import { Switch } from "@repo/ui/components/ui/switch";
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
      write: z.boolean(),
    }),
  ),
});
type Options = z.infer<typeof optionsSchema>;
type Phase = "starting" | "picker" | "submitting" | "error";
type Selection = Record<string, string[]>;

const expired = "Start the connection again from your MCP client.";

function submitConnection(body: {
  externalAuthId?: string;
  allowRootCreate?: boolean;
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

async function loadConnectionOptions(): Promise<Options | null> {
  const res = await fetch(backendUrl("/api/mcp/connect"), {
    credentials: "include",
    referrerPolicy: "no-referrer",
  });
  if (res.status === 401) {
    await signInWithGoogle();
    return null;
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(body?.error ?? expired);
  }
  const parsed = optionsSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new Error(expired);
  return parsed.data;
}

export default function ConnectMcp() {
  const [params] = useSearchParams();
  const [externalAuthId] = useState(() => params.get("external_auth_id"));
  const resume = params.get("resume") === "1";
  const initialError = params.has("error")
    ? "Google sign-in failed. " + expired
    : !externalAuthId && !resume
      ? expired
      : "";
  const started = useRef(false);
  const [phase, setPhase] = useState<Phase>(
    initialError ? "error" : "starting",
  );
  const [options, setOptions] = useState<Options | null>(null);
  const [selection, setSelection] = useState<Selection>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [allowRootCreate, setAllowRootCreate] = useState(false);
  const [error, setError] = useState(initialError);

  useEffect(() => {
    if (initialError || started.current) return;
    started.current = true;
    const pending = externalAuthId
      ? submitConnection({ externalAuthId }).then((res) => {
          if (!res.ok) throw new Error(expired);
          return loadConnectionOptions();
        })
      : loadConnectionOptions();
    void pending
      .then((data) => {
        if (!data) return;
        const readScopes = data.scopes
          .filter((scope) => !scope.write)
          .map((scope) => scope.id);
        const initial: Selection = {};
        for (const collection of data.collections) {
          if (collection.canGrant) initial[collection.id] = readScopes;
        }
        setOptions(data);
        setSelection(initial);
        setPhase("picker");
      })
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : expired);
        setPhase("error");
      });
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
  const readScopeIds =
    options?.scopes.filter((scope) => !scope.write).map((scope) => scope.id) ??
    [];
  const gridStyle = {
    gridTemplateColumns: `minmax(9rem, 2fr) repeat(${allScopeIds.length}, minmax(3.75rem, 1fr))`,
  };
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
  const canCreateRoots = selectedRows.some(([, scopes]) =>
    scopes.includes("collections:write"),
  );
  const allSelected =
    grantable.length > 0 &&
    grantable.every((collection) => {
      const scopes = selection[collection.id] ?? [];
      return (
        readScopeIds.length > 0 &&
        readScopeIds.every((id) => scopes.includes(id))
      );
    });

  function withDependentScopes(scopes: string[]) {
    const needsBrowse =
      scopes.includes("items:read") || scopes.includes("items:write");
    const merged = needsBrowse
      ? [...new Set([...scopes, "collections:read"])]
      : scopes;
    return allScopeIds.filter((id) => merged.includes(id));
  }

  function setRow(collectionId: string, scopes: string[]) {
    setSelection((current) => ({
      ...current,
      [collectionId]: withDependentScopes(scopes),
    }));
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
    setRow(collectionId, current.length > 0 ? [] : readScopeIds);
  }

  function applyAll() {
    setSelection((current) => {
      const next = { ...current };
      for (const collection of grantable) {
        const scopes = current[collection.id] ?? [];
        next[collection.id] = allScopeIds.filter(
          (id) => readScopeIds.includes(id) || scopes.includes(id),
        );
      }
      return next;
    });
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
        allowRootCreate: allowRootCreate && canCreateRoots,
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
      window.history.replaceState(
        window.history.state,
        "",
        "/connect/mcp?resume=1",
      );
      window.location.assign(completion.data.redirectUri);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : expired);
      setPhase("picker");
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 py-6 sm:px-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Connect to DEX</h1>
        <p className="text-sm text-muted-foreground">
          Choose what this client can do in each collection. You can disconnect
          it later under Settings → MCP.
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
                {selectedRows.length === 0
                  ? "No access selected"
                  : selectedRows.some(([, scopes]) =>
                        scopes.some((id) => !readScopeIds.includes(id)),
                      )
                    ? "Includes write access"
                    : "Read-only"}
              </Badge>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={phase === "submitting"}
                onClick={allSelected ? clearAll : applyAll}
              >
                {allSelected ? "Clear all" : "Allow read access to all"}
              </Button>
            </div>
          </div>

          <div className="relative">
            <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search collections..."
              aria-label="Search collections"
              value={searchQuery}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                setSearchQuery(event.target.value)
              }
              className="h-8 pl-9"
            />
          </div>

          <div className="max-h-60 overflow-auto rounded-lg border">
            <div className="min-w-[30rem]">
              <div
                className="sticky top-0 z-20 grid items-center border-b bg-muted"
                style={gridStyle}
              >
                <div className="sticky left-0 self-stretch bg-muted px-2.5 py-2 text-xs font-medium">
                  Collection
                </div>
                {options.scopes.map((scope) => (
                  <div
                    key={scope.id}
                    className="px-1.5 py-2 text-center text-xs leading-tight font-medium"
                    title={scope.description}
                  >
                    {scope.label}
                  </div>
                ))}
              </div>
              {filteredCollections.length === 0 ? (
                <p className="px-3 py-4 text-center text-sm text-muted-foreground">
                  No collections found
                </p>
              ) : (
                filteredCollections.map((collection) => {
                  const scopes = selection[collection.id] ?? [];
                  const disabled = !collection.canGrant;
                  return (
                    <div
                      key={collection.id}
                      style={gridStyle}
                      className={`grid items-center border-b last:border-b-0 ${
                        disabled ? "opacity-50" : ""
                      }`}
                    >
                      <label
                        className={`sticky left-0 z-10 flex min-w-0 items-center gap-2 self-stretch border-r bg-background px-2.5 py-2 ${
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
                            <span
                              className="truncate text-sm font-medium"
                              title={collection.title}
                            >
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
                          className="flex justify-center px-1.5 py-2"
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
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-lg border px-4 py-3">
            <div>
              <Label htmlFor="allow-root-create" className="text-sm">
                Create new top-level collections
              </Label>
              <p className="text-xs text-muted-foreground">
                Requires “Create collections” on at least one selected
                collection. Separate from creating sub-collections under a
                collection you can already update.
              </p>
            </div>
            <Switch
              id="allow-root-create"
              checked={allowRootCreate && canCreateRoots}
              disabled={phase === "submitting" || !canCreateRoots}
              onCheckedChange={(checked) =>
                setAllowRootCreate(canCreateRoots && checked)
              }
            />
          </div>

          <details className="text-xs text-muted-foreground">
            <summary className="w-fit cursor-pointer">
              Permission details
            </summary>
            <ul className="mt-2 space-y-1">
              {options.scopes.map((scope) => (
                <li key={scope.id}>
                  <span className="font-medium text-foreground">
                    {scope.label}:
                  </span>{" "}
                  {scope.description}
                </li>
              ))}
            </ul>
          </details>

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
