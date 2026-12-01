import type { ReactNode } from "react";

export function SettingsPageHeader({
  title,
  description,
  info,
  action,
}: {
  title: string;
  description: string;
  info?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <h1 className="text-3xl font-display">{title}</h1>
          {info}
        </div>
        <p className="text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  );
}
