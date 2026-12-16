import { AppSidebar } from "~/components/dashboard/sidebar/app-sidebar";
import { Separator } from "@repo/ui/components/ui/separator";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@repo/ui/components/ui/sidebar";
import { Outlet } from "react-router-dom";
import {
  CollectionBreadcrumbs,
  HeaderActions,
} from "~/components/dashboard/header";
import { DndProvider } from "~/components/providers/dnd-provider";
import { ShortcutsDialog } from "~/components/gallery/shortcuts-dialog";

export default function DashboardLayout() {
  return (
    <DndProvider>
      <SidebarProvider>
        <AppSidebar variant="sidebar" />
        <SidebarInset className="min-w-0 min-h-dvh">
          <header className="flex h-[calc(3.5rem+env(safe-area-inset-top,0px))] pt-[env(safe-area-inset-top,0px)] shrink-0 items-center gap-2 sm:gap-2.5 px-4 md:px-8 sticky top-0 z-20 bg-background/85 backdrop-blur-md">
            <SidebarTrigger className="-ml-1 size-9 md:size-8 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted/70 active:scale-[0.95] transition-[transform,background-color,color] duration-150" />
            <Separator
              orientation="vertical"
              className="mr-1 data-[orientation=vertical]:h-4 bg-border/60"
            />
            <CollectionBreadcrumbs />
            <div className="ml-auto">
              <HeaderActions />
            </div>
          </header>
          <div className="flex flex-1 flex-col gap-4">
            <Outlet />
          </div>
        </SidebarInset>
        <ShortcutsDialog />
      </SidebarProvider>
    </DndProvider>
  );
}
