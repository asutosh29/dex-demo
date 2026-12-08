import { memo, useEffect, useMemo, useState, useRef } from "react";

import { useDroppable, useDndMonitor } from "@dnd-kit/core";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
} from "@repo/ui/components/ui/sidebar";
import { Tabs, TabsList, TabsTrigger } from "@repo/ui/components/ui/tabs";
import {
  Hash,
  Loader2,
  Plus,
  Ellipsis,
  Pencil,
  Trash2,
  Check,
  X,
  ArrowLeft,
  Moon,
  Sun,
} from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { useTheme } from "~/components/providers/theme-provider";
import { canUpdateCollection, type Role } from "@repo/server/rbac/helpers";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { authClient } from "~/lib/auth-client";
import { trpc, type RouterOutputs } from "~/lib/trpc";
import { useUserCollections } from "~/lib/hooks/use-user-collections";
import { AddCollectionDialogTrigger } from "./add-collection-dialog";
import { NavUser } from "./nav-user";
import { ChecklistCard } from "../onboarding/checklist";
import { SettingsNav } from "~/components/settings/settings-nav";
import { MemberAvatarGroup } from "../collections/manage-members/member-avatar-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@repo/ui/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@repo/ui/components/ui/alert-dialog";
import { Input } from "@repo/ui/components/ui/input";
import { Button } from "@repo/ui/components/ui/button";
import { toast } from "@repo/ui/components/ui/sonner";

type UserCollection =
  RouterOutputs["collections"]["getUserCollections"][number];

type SubCollection = RouterOutputs["collections"]["getSubCollections"][number];

const SubCollectionSidebarItem = memo(function SubCollectionSidebarItem({
  subCollection,
  parentId,
  isActive,
  canRename,
}: {
  subCollection: SubCollection;
  parentId: string;
  isActive: boolean;
  canRename: boolean;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(subCollection.title);
  const inputRef = useRef<HTMLInputElement>(null);
  const utils = trpc.useUtils();

  const droppableData = useMemo(
    () => ({ type: "collection" as const, collection: subCollection }),
    [subCollection],
  );

  const { setNodeRef, isOver } = useDroppable({
    id: `sidebar:${subCollection.id}`,
    data: droppableData,
  });

  const { mutate: rename, isPending: isRenaming } =
    trpc.collections.update.useMutation({
      onSuccess: () => {
        setIsEditing(false);
        utils.collections.getSubCollections.invalidate({ parentId });
        // Item cards show their sub-collection's title from the parent's items.
        utils.collections.get.invalidate({ id: parentId });
        toast.success("Sub-collection renamed");
      },
      onError: () => toast.error("Couldn't rename sub-collection"),
    });

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  const cancelEdit = () => {
    setIsEditing(false);
    setEditValue(subCollection.title);
  };

  const commitEdit = () => {
    const title = editValue.trim();
    if (!title || title === subCollection.title) return cancelEdit();
    rename({ id: subCollection.id, title });
  };

  if (isEditing) {
    return (
      <SidebarMenuSubItem>
        <Input
          ref={inputRef}
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitEdit();
            else if (e.key === "Escape") cancelEdit();
          }}
          onBlur={commitEdit}
          disabled={isRenaming}
          aria-label="Sub-collection name"
          className="h-7 text-sm px-2 py-0 focus-visible:ring-1"
        />
      </SidebarMenuSubItem>
    );
  }

  return (
    <SidebarMenuSubItem>
      <SidebarMenuSubButton
        asChild
        isActive={isActive}
        className={cn(isOver && "bg-secondary", canRename && "pr-7")}
      >
        <Link
          ref={setNodeRef}
          to={`/dashboard/${parentId}?sub=${subCollection.id}`}
          title={subCollection.title}
          className={cn(isOver && "animate-pulse")}
        >
          <Hash />
          <span>{subCollection.title}</span>
        </Link>
      </SidebarMenuSubButton>
      {canRename && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="absolute top-1/2 right-1 flex size-5 -translate-y-1/2 items-center justify-center rounded-md text-sidebar-foreground opacity-0 hover:bg-sidebar-accent focus-visible:opacity-100 group-hover/menu-sub-item:opacity-100 data-[state=open]:opacity-100 [&>svg]:size-4"
            >
              <Ellipsis />
              <span className="sr-only">More</span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="right" align="start">
            <DropdownMenuItem onClick={() => setIsEditing(true)}>
              <Pencil className="size-4" />
              <span>Rename</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </SidebarMenuSubItem>
  );
});

const CollectionMenuItem = memo(function CollectionMenuItem({
  collection,
  isActive,
}: {
  collection: UserCollection;
  isActive: boolean;
}) {
  const { pathname, search } = useLocation();
  const activeSubCollectionId = useMemo(
    () => new URLSearchParams(search).get("sub"),
    [search],
  );
  // Latch: once this collection is hovered during a drag, keep sub-collections
  // visible until the drag ends — so moving onto a child chip doesn't collapse them.
  const [isExpandedForDrag, setIsExpandedForDrag] = useState(false);

  const droppableData = useMemo(
    () => ({
      type: "collection" as const,
      collection,
    }),
    [collection],
  );

  const { setNodeRef, isOver } = useDroppable({
    id: collection.id!,
    data: droppableData,
  });

  // Latch open when this root collection is first hovered during a drag;
  // reset when the drag ends so it collapses back to its default state.
  useDndMonitor({
    onDragOver: ({ over }) => {
      if (over?.id === collection.id) setIsExpandedForDrag(true);
    },
    onDragEnd: () => setIsExpandedForDrag(false),
    onDragCancel: () => setIsExpandedForDrag(false),
  });

  const { data: members, isLoading } =
    trpc.collectionAccess.getMembers.useQuery(
      {
        collectionId: collection.id,
      },
      {
        enabled: collection.isShared as boolean,
      },
    );

  const { data: subCollections } = trpc.collections.getSubCollections.useQuery(
    {
      parentId: collection.id,
    },
    {
      enabled: isActive || isExpandedForDrag,
    },
  );

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={isActive}
        asChild
        className={cn(
          "transition-all",
          isOver && "bg-secondary",
          isActive || isOver ? "text-foreground" : "text-muted-foreground",
        )}
      >
        <Link
          ref={setNodeRef}
          to={`/dashboard/${collection.id}`}
          prefetch="intent"
          className={cn(
            isOver && "animate-pulse",
            "flex w-full justify-between",
          )}
        >
          <div className="inline-flex items-center gap-2">
            <Hash className="size-4" />
            <span
              className={cn(
                "truncate",
                collection.isShared ? "max-w-[10ch]" : "max-w-[12ch]",
              )}
            >
              {collection.title}
            </span>
          </div>
          {(collection.isShared as boolean) && (
            <MemberAvatarGroup
              showMemberCount
              members={members || []}
              isLoading={isLoading}
            />
          )}
        </Link>
      </SidebarMenuButton>
      {(isActive || isExpandedForDrag) &&
        subCollections &&
        subCollections.length > 0 && (
          <SidebarMenuSub
            data-state={isActive ? "open" : "closed"}
            className="data-[state=open]:animate-in data-[state=open]:slide-in-from-top-5 data-[state=closed]:animate-out data-[state=closed]:fade-out-0"
          >
            {subCollections.map((subCollection) => (
              <SubCollectionSidebarItem
                key={subCollection.id}
                subCollection={subCollection}
                parentId={collection.id}
                canRename={canUpdateCollection(collection.role as Role)}
                isActive={
                  pathname === `/dashboard/${collection.id}` &&
                  activeSubCollectionId === subCollection.id
                }
              />
            ))}
          </SidebarMenuSub>
        )}
    </SidebarMenuItem>
  );
});

type Thread = RouterOutputs["threads"]["list"]["threads"][number];

const ThreadMenuItem = memo(function ThreadMenuItem({
  thread,
  isActive,
}: {
  thread: Thread;
  isActive: boolean;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(thread.title || "");
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const utils = trpc.useUtils();

  const { mutate: rename, isPending: isRenaming } =
    trpc.threads.rename.useMutation({
      onSuccess: () => {
        setIsEditing(false);
        utils.threads.list.invalidate();
        toast.success("Thread renamed");
      },
    });

  const { mutate: deleteThread, isPending: isDeleting } =
    trpc.threads.delete.useMutation({
      onSuccess: () => {
        utils.threads.list.invalidate();
        if (isActive) {
          navigate("/chat", { replace: true });
        }
        toast.success("Thread deleted");
      },
    });

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  const handleRename = () => {
    if (editValue.trim() === "" || editValue === thread.title) {
      setIsEditing(false);
      setEditValue(thread.title || "");
      return;
    }
    rename({ threadId: thread.id, title: editValue.trim() });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      handleRename();
    } else if (e.key === "Escape") {
      setIsEditing(false);
      setEditValue(thread.title || "");
    }
  };

  return (
    <>
      <SidebarMenuItem>
        {isEditing ? (
          <div className="flex items-center gap-1 overflow-hidden px-2 h-8 w-full group-data-[collapsible=icon]:hidden">
            <Input
              ref={inputRef}
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onKeyDown={onKeyDown}
              className="h-7 text-sm px-2 py-0 focus-visible:ring-1"
              disabled={isRenaming}
            />
            <Button
              size="icon"
              variant="ghost"
              className="size-7 shrink-0"
              onClick={handleRename}
              disabled={isRenaming}
            >
              <Check className="size-3.5" />
            </Button>
            <button
              className="inline-flex items-center justify-center p-0 size-7 shrink-0 hover:bg-accent hover:text-accent-foreground rounded-md disabled:opacity-50"
              onClick={() => {
                setIsEditing(false);
                setEditValue(thread.title || "");
              }}
              disabled={isRenaming}
            >
              <X className="size-3.5" />
            </button>
          </div>
        ) : (
          <>
            <SidebarMenuButton isActive={isActive} asChild>
              <Link to={`/chat/${thread.id}`}>
                {/* <MessageSquare className="size-4" /> */}
                <span className="truncate max-w-[16ch]">
                  {thread.title || "New Conversation"}
                </span>
              </Link>
            </SidebarMenuButton>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuAction showOnHover>
                  <Ellipsis />
                  <span className="sr-only">More</span>
                </SidebarMenuAction>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="right" align="start">
                <DropdownMenuItem onClick={() => setIsEditing(true)}>
                  <Pencil className="size-4" />
                  <span>Rename</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setDeleteConfirmOpen(true)}
                  className="text-destructive focus:text-destructive"
                >
                  <Trash2 className="size-4" />
                  <span>Delete</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </SidebarMenuItem>

      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete your
              chat history for this thread.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                deleteThread({ threadId: thread.id });
                setDeleteConfirmOpen(false);
              }}
              disabled={isDeleting}
            >
              {isDeleting ? "Deleting..." : "Delete Thread"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
});

function ChatHistoryList({ currentThreadId }: { currentThreadId?: string }) {
  const { data, isLoading } = trpc.threads.list.useQuery({});

  return (
    <SidebarGroup>
      <SidebarGroupLabel>Recents</SidebarGroupLabel>
      <SidebarGroupAction title="New Chat" asChild>
        <Link to="/chat">
          <Plus /> <span className="sr-only">New Chat</span>
        </Link>
      </SidebarGroupAction>
      <SidebarGroupContent>
        <SidebarMenu>
          {isLoading ? (
            <SidebarMenuItem>
              <SidebarMenuButton>
                <Loader2 className="animate-spin text-muted-foreground mx-auto" />
              </SidebarMenuButton>
            </SidebarMenuItem>
          ) : (
            data?.threads.map((thread) => (
              <ThreadMenuItem
                key={thread.id}
                thread={thread}
                isActive={currentThreadId === thread.id}
              />
            ))
          )}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

function CollectionsList({
  privateCollections,
  sharedCollections,
  isLoading,
  pathname,
}: {
  privateCollections: UserCollection[];
  sharedCollections: UserCollection[];
  isLoading: boolean;
  pathname: string;
}) {
  return (
    <>
      <SidebarGroup data-tour="private">
        <SidebarGroupLabel>Private</SidebarGroupLabel>
        <AddCollectionDialogTrigger>
          <SidebarGroupAction title="Add Collection">
            <Plus /> <span className="sr-only">Add Collection</span>
          </SidebarGroupAction>
        </AddCollectionDialogTrigger>
        <SidebarGroupContent>
          <SidebarMenu>
            {isLoading ? (
              <SidebarMenuItem>
                <SidebarMenuButton>
                  <Loader2 className="animate-spin text-muted-foreground" />
                </SidebarMenuButton>
              </SidebarMenuItem>
            ) : (
              privateCollections.map((collection: UserCollection) => (
                <CollectionMenuItem
                  key={collection.id}
                  collection={collection}
                  isActive={pathname.includes(`/dashboard/${collection.id}`)}
                />
              ))
            )}
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>

      {sharedCollections.length > 0 && (
        <SidebarGroup data-tour="shared">
          <SidebarGroupLabel>Shared</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {sharedCollections.map((collection: UserCollection) => (
                <CollectionMenuItem
                  key={collection.id}
                  collection={collection}
                  isActive={pathname.includes(`/dashboard/${collection.id}`)}
                />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      )}
    </>
  );
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { data: session } = authClient.useSession();
  const { data: collections, isLoading } = useUserCollections();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const isDark = theme === "dark";

  const isSettings = pathname.startsWith("/settings");
  const activeTab = pathname.startsWith("/chat") ? "chats" : "collections";
  const threadId = pathname.startsWith("/chat/")
    ? pathname.split("/chat/")[1]
    : undefined;

  const privateCollections = useMemo(
    () => collections?.filter((c: UserCollection) => !c.isShared) ?? [],
    [collections],
  );

  const sharedCollections = useMemo(
    () => collections?.filter((c: UserCollection) => c.isShared) ?? [],
    [collections],
  );

  // Prefetch members for all shared collections to avoid N+1 queries
  const utils = trpc.useUtils();
  useEffect(() => {
    if (sharedCollections.length > 0) {
      sharedCollections.forEach((collection: UserCollection) => {
        utils.collectionAccess.getMembers.prefetch({
          collectionId: collection.id,
        });
      });
    }
  }, [sharedCollections, utils]);

  const handleTabChange = (value: string) => {
    if (value === "chats") {
      navigate("/chat");
    } else {
      navigate("/dashboard");
    }
  };

  return (
    <Sidebar {...props}>
      <SidebarHeader className="gap-3 px-3 pt-3 pb-2">
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 rounded-full px-1.5 py-1 hover:bg-muted/70 transition-colors"
          >
            <img
              src="/logo.svg"
              alt="Dex"
              className="size-5 invert dark:invert-0"
            />
            <span className="font-semibold text-[15px] tracking-tight">
              Dex
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setTheme(isDark ? "light" : "dark")}
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            title={isDark ? "Light mode" : "Dark mode"}
            className="size-7 rounded-full inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors cursor-pointer"
          >
            {isDark ? (
              <Sun className="size-3.5" />
            ) : (
              <Moon className="size-3.5" />
            )}
          </button>
        </div>
        {isSettings ? (
          <Tabs value="settings" className="animate-in fade-in-0 duration-200">
            <TabsList className="w-full h-8 rounded-full bg-zinc-200/65 dark:bg-muted/70 p-0.5">
              <TabsTrigger
                value="settings"
                className="relative flex-1 rounded-full text-xs data-[state=active]:shadow-xs"
                asChild
              >
                <Link to="/dashboard" aria-label="Back to dashboard">
                  <ArrowLeft className="absolute left-2.5 size-3.5" />
                  Settings
                </Link>
              </TabsTrigger>
            </TabsList>
          </Tabs>
        ) : (
          <Tabs
            value={activeTab}
            onValueChange={handleTabChange}
            className="animate-in fade-in-0 duration-200"
          >
            <TabsList className="w-full h-8 rounded-full bg-zinc-200/65 dark:bg-muted/70 p-0.5">
              <TabsTrigger
                value="collections"
                className="flex-1 rounded-full text-xs font-medium data-[state=active]:bg-background data-[state=active]:shadow-xs"
              >
                Collections
              </TabsTrigger>
              <TabsTrigger
                value="chats"
                className="flex-1 rounded-full text-xs font-medium data-[state=active]:bg-background data-[state=active]:shadow-xs"
                data-tour="chats-tab"
              >
                Chats
              </TabsTrigger>
            </TabsList>
          </Tabs>
        )}
      </SidebarHeader>
      <SidebarContent
        key={isSettings ? "settings" : activeTab}
        className="animate-in fade-in-0 slide-in-from-left-2 duration-200"
      >
        {isSettings ? (
          <SettingsNav />
        ) : activeTab === "chats" ? (
          <ChatHistoryList currentThreadId={threadId} />
        ) : (
          <CollectionsList
            privateCollections={privateCollections}
            sharedCollections={sharedCollections}
            isLoading={isLoading}
            pathname={pathname}
          />
        )}
      </SidebarContent>
      {session?.user && (
        <SidebarFooter>
          <ChecklistCard />
          <NavUser user={session.user} />
        </SidebarFooter>
      )}
      <SidebarRail />
    </Sidebar>
  );
}
