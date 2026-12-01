import { useState } from "react";
import { Globe } from "@repo/ui/icons";
import { domain } from "~/lib/chat/domain";

/** A site's favicon, or a globe if it can't be loaded. */
export function Favicon({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <Globe />;
  return (
    <img
      src={`https://www.google.com/s2/favicons?domain=${domain(url)}&sz=32`}
      alt=""
      onError={() => setFailed(true)}
    />
  );
}
