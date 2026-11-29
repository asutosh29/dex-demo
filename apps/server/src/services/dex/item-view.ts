export function itemView(item: {
  id: string;
  title: string;
  url: string;
  tldr: string;
  tags: string[];
}) {
  return {
    id: item.id,
    title: item.title,
    url: item.url,
    tldr: item.tldr,
    tags: item.tags,
  };
}
