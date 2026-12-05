import { useMemo, useState, type ReactNode } from "react";
import { Badge } from "@repo/ui/components/ui/badge";
import { Button } from "@repo/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@repo/ui/components/ui/card";
import { Checkbox } from "@repo/ui/components/ui/checkbox";
import { Input } from "@repo/ui/components/ui/input";
import { Label } from "@repo/ui/components/ui/label";
import { ScrollArea } from "@repo/ui/components/ui/scroll-area";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@repo/ui/components/ui/tabs";
import { Switch } from "@repo/ui/components/ui/switch";
import { Search } from "@repo/ui/icons";

const SCOPES = [
  { id: "items:search", label: "Search", write: false },
  { id: "items:read", label: "Read", write: false },
  { id: "collections:read", label: "Browse", write: false },
  { id: "items:write", label: "Add", write: true },
  { id: "collections:write", label: "Sub-collections", write: true },
] as const;

const COLLECTIONS = [
  { id: "1", title: "Research", isShared: false, canGrant: true },
  { id: "2", title: "Team reads", isShared: true, canGrant: true },
  { id: "3", title: "Guest board", isShared: true, canGrant: false },
  { id: "4", title: "Personal", isShared: false, canGrant: true },
];

type Selection = Record<string, string[]>;

function presetReadOnly() {
  return SCOPES.filter((s) => !s.write).map((s) => s.id);
}

export default function McpConnectOptions() {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"selected" | "all">("selected");
  const [allowRootCreate, setAllowRootCreate] = useState(false);
  const [selection, setSelection] = useState<Selection>(() => {
    const initial: Selection = {};
    for (const row of COLLECTIONS) {
      if (row.canGrant) initial[row.id] = presetReadOnly();
    }
    return initial;
  });

  const filtered = useMemo(
    () =>
      COLLECTIONS.filter((row) =>
        row.title.toLowerCase().includes(query.toLowerCase()),
      ),
    [query],
  );

  const selectedCount = Object.values(selection).filter(
    (s) => s.length > 0,
  ).length;

  function setRow(id: string, scopes: string[]) {
    setSelection((current) => ({ ...current, [id]: scopes }));
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-6 py-10">
      <header className="space-y-1">
        <h1 className="font-display text-3xl">MCP connect UI</h1>
        <p className="text-muted-foreground">
          Dev-only iterations for `/connect/mcp`. Pick one layout to ship.
        </p>
      </header>

      <Tabs defaultValue="a">
        <TabsList>
          <TabsTrigger value="a">A · Mode first</TabsTrigger>
          <TabsTrigger value="b">B · Two-pane</TabsTrigger>
          <TabsTrigger value="c">C · Matrix</TabsTrigger>
        </TabsList>

        <TabsContent value="a" className="space-y-4 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Access mode</CardTitle>
              <CardDescription>
                Mirrors API key settings: all collections vs selected.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={mode === "all" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setMode("all")}
                >
                  All collections
                </Button>
                <Button
                  type="button"
                  variant={mode === "selected" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setMode("selected")}
                >
                  Selected collections
                </Button>
              </div>
              <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
                <div>
                  <p className="text-sm font-medium">
                    Create new top-level collections
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Off by default; separate from sub-collection write access.
                  </p>
                </div>
                <Switch
                  checked={allowRootCreate}
                  onCheckedChange={setAllowRootCreate}
                />
              </div>
              {mode === "selected" ? (
                <ScrollArea className="h-48 rounded-md border">
                  <ul className="divide-y p-2">
                    {COLLECTIONS.map((row) => (
                      <li
                        key={row.id}
                        className="flex items-center justify-between py-2 text-sm"
                      >
                        <span>{row.title}</span>
                        <Badge variant="outline">
                          {(selection[row.id] ?? []).length > 0
                            ? "Included"
                            : "Skipped"}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </ScrollArea>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent
          value="b"
          className="grid gap-4 pt-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]"
        >
          <Card>
            <CardHeader>
              <CardTitle>Signed in</CardTitle>
              <CardDescription>you@example.com</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p>
                <span className="text-muted-foreground">Summary:</span>{" "}
                {selectedCount} collection{selectedCount === 1 ? "" : "s"}
              </p>
              <Badge variant="secondary">
                {selectedCount === 0 ? "No access selected" : "Read + add"}
              </Badge>
              <Button type="button" variant="link" className="h-auto p-0">
                Switch account
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Collections</CardTitle>
              <div className="relative pt-2">
                <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="h-8 pl-9"
                  placeholder="Search…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {filtered.map((row) => (
                <div
                  key={row.id}
                  className="flex items-center justify-between rounded-md border px-3 py-2"
                >
                  <div>
                    <p className="text-sm font-medium">{row.title}</p>
                    {!row.canGrant ? (
                      <p className="text-xs text-muted-foreground">
                        Admin or owner required
                      </p>
                    ) : null}
                  </div>
                  <select
                    className="rounded border bg-background px-2 py-1 text-xs"
                    disabled={!row.canGrant}
                    value={
                      (selection[row.id] ?? []).some(
                        (id) => SCOPES.find((s) => s.id === id)?.write,
                      )
                        ? "write"
                        : (selection[row.id] ?? []).length > 0
                          ? "read"
                          : "none"
                    }
                    onChange={(e) => {
                      const value = e.target.value;
                      if (value === "none") setRow(row.id, []);
                      else if (value === "read")
                        setRow(row.id, presetReadOnly());
                      else
                        setRow(
                          row.id,
                          SCOPES.map((s) => s.id).filter(
                            (id) =>
                              id !== "collections:write" || value === "write",
                          ),
                        );
                    }}
                  >
                    <option value="none">No access</option>
                    <option value="read">Read</option>
                    <option value="write">Read &amp; write</option>
                  </select>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="c" className="space-y-4 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              {selectedCount === 0
                ? "No access selected"
                : `${selectedCount} selected`}
            </Badge>
            <div className="flex items-center gap-2 text-sm">
              <Checkbox
                id="root-create"
                checked={allowRootCreate}
                onCheckedChange={(checked) =>
                  setAllowRootCreate(checked === true)
                }
              />
              <Label htmlFor="root-create">
                Allow new top-level collections
              </Label>
            </div>
          </div>
          <motionlessMatrix
            filtered={filtered}
            selection={selection}
            setRow={setRow}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function motionlessMatrix({
  filtered,
  selection,
  setRow,
}: {
  filtered: typeof COLLECTIONS;
  selection: Selection;
  setRow: (id: string, scopes: string[]) => void;
}) {
  return (
    <motionless className="overflow-auto rounded-lg border">
      <table className="w-full min-w-[32rem] text-sm">
        <thead className="bg-muted text-xs">
          <tr>
            <th className="px-3 py-2 text-left">Collection</th>
            {SCOPES.map((scope) => (
              <th key={scope.id} className="px-2 py-2 text-center">
                {scope.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filtered.map((row) => {
            const scopes = selection[row.id] ?? [];
            return (
              <tr key={row.id} className="border-t">
                <td className="px-3 py-2 font-medium">{row.title}</td>
                {SCOPES.map((scope) => (
                  <td key={scope.id} className="text-center">
                    <Checkbox
                      disabled={!row.canGrant}
                      checked={scopes.includes(scope.id)}
                      onCheckedChange={() => {
                        const next = scopes.includes(scope.id)
                          ? scopes.filter((id) => id !== scope.id)
                          : [...scopes, scope.id];
                        const withBrowse = next.some(
                          (id) => id === "items:read" || id === "items:write",
                        )
                          ? [...new Set([...next, "collections:read"])]
                          : next;
                        setRow(row.id, withBrowse);
                      }}
                    />
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </motionless>
  );
}

/** Avoid importing motion only for the review page wrapper. */
function motionless({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={className}>{children}</div>;
}
