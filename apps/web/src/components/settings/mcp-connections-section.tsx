import { formatDistanceToNow } from "date-fns";
import { Badge } from "@repo/ui/components/ui/badge";
import { Button } from "@repo/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@repo/ui/components/ui/card";
import { Skeleton } from "@repo/ui/components/ui/skeleton";
import { toast } from "@repo/ui/components/ui/sonner";
import { trpc } from "~/lib/trpc";

const scopeLabels: Record<string, string> = {
  "items:search": "Search",
  "items:read": "Read",
  "collections:read": "Browse",
  "items:write": "Add items",
  "collections:write": "Create collections",
};

export function McpConnectionsSection() {
  const utils = trpc.useUtils();
  const { data: connections, isLoading } = trpc.mcp.listConnections.useQuery();
  const revoke = trpc.mcp.revokeConnection.useMutation({
    onSuccess: () => {
      void utils.mcp.listConnections.invalidate();
      toast.success("MCP connection disconnected");
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  if (isLoading) {
    return <Skeleton className="h-36" />;
  }

  if (!connections || connections.length === 0) return null;

  return (
    <section className="space-y-3">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">OAuth connections</h2>
        <p className="text-sm text-muted-foreground">
          MCP clients connected with your account. Disconnecting takes effect
          immediately and can be undone by reconnecting the client.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {connections.map((connection) => (
          <Card key={connection.id}>
            <CardHeader>
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <CardTitle className="text-base">MCP OAuth client</CardTitle>
                  <CardDescription>
                    Connected{" "}
                    {formatDistanceToNow(new Date(connection.createdAt), {
                      addSuffix: true,
                    })}
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={revoke.isPending}
                  onClick={() => {
                    if (
                      confirm(
                        "Disconnect this MCP client? It will lose access immediately.",
                      )
                    ) {
                      revoke.mutate({ grantId: connection.id });
                    }
                  }}
                >
                  Disconnect
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {connection.collections.map((collection) => (
                <div key={collection.id} className="space-y-1">
                  <p className="text-sm font-medium">{collection.title}</p>
                  <div className="flex flex-wrap gap-1">
                    {collection.scopes.map((scope) => (
                      <Badge key={scope} variant="outline">
                        {scopeLabels[scope] ?? scope}
                      </Badge>
                    ))}
                  </div>
                </div>
              ))}
              {connection.allowRootCreate ? (
                <p className="text-xs text-muted-foreground">
                  Can create new top-level collections
                </p>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
