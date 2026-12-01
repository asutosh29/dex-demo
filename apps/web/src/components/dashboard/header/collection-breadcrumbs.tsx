import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@repo/ui/components/ui/breadcrumb";
import { Link, useLocation, useParams } from "react-router-dom";
import { useCollectionQuery } from "~/lib/hooks/use-collection-query";
import { SETTINGS_SECTIONS } from "~/components/settings/settings-nav";

const CollectionBreadcrumbContent = () => {
  const { collectionId } = useParams();
  const { data: collection } = useCollectionQuery(collectionId);

  return (
    <>
      <BreadcrumbItem>
        <BreadcrumbLink asChild>
          <Link to="/dashboard">Home</Link>
        </BreadcrumbLink>
      </BreadcrumbItem>
      {collection && (
        <>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage className="max-w-[16ch] truncate">
              {collection.title}
            </BreadcrumbPage>
          </BreadcrumbItem>
        </>
      )}
    </>
  );
};

const ChatBreadcrumbContent = () => {
  const { threadId } = useParams();

  // TODO: Replace with real thread title lookup once integrated
  const threadTitle = threadId ? `Thread ${threadId}` : null;

  return (
    <>
      <BreadcrumbItem>
        <BreadcrumbLink asChild>
          <Link to="/chat">Chat</Link>
        </BreadcrumbLink>
      </BreadcrumbItem>
      {threadTitle && (
        <>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage className="max-w-[20ch] truncate">
              {threadTitle}
            </BreadcrumbPage>
          </BreadcrumbItem>
        </>
      )}
    </>
  );
};

const SettingsBreadcrumbContent = () => {
  const { pathname } = useLocation();
  const section = SETTINGS_SECTIONS.find((s) => s.to === pathname);

  return (
    <>
      <BreadcrumbItem>
        <BreadcrumbLink asChild>
          <Link to="/settings">Settings</Link>
        </BreadcrumbLink>
      </BreadcrumbItem>
      {section && (
        <>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{section.label}</BreadcrumbPage>
          </BreadcrumbItem>
        </>
      )}
    </>
  );
};

export const CollectionBreadcrumbs = () => {
  const { pathname } = useLocation();
  const isChatRoute = pathname.startsWith("/chat");
  const isSettingsRoute = pathname.startsWith("/settings");

  return (
    <Breadcrumb>
      <BreadcrumbList>
        {isSettingsRoute ? (
          <SettingsBreadcrumbContent />
        ) : isChatRoute ? (
          <ChatBreadcrumbContent />
        ) : (
          <CollectionBreadcrumbContent />
        )}
      </BreadcrumbList>
    </Breadcrumb>
  );
};
