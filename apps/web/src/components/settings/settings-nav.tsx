import { Link, useLocation } from "react-router-dom";
import { Key, Settings2 } from "@repo/ui/icons";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@repo/ui/components/ui/sidebar";

export const SETTINGS_SECTIONS = [
  { to: "/settings/mcp", label: "MCP", icon: Key },
  { to: "/settings/model-keys", label: "Model keys", icon: Settings2 },
] as const;

export function SettingsNav() {
  const { pathname } = useLocation();

  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          {SETTINGS_SECTIONS.map(({ to, label, icon: Icon }) => {
            const isActive = pathname === to;
            return (
              <SidebarMenuItem key={to}>
                <SidebarMenuButton
                  asChild
                  isActive={isActive}
                  className={
                    isActive ? "text-foreground" : "text-muted-foreground"
                  }
                >
                  <Link to={to}>
                    <Icon className="size-4" />
                    <span>{label}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
