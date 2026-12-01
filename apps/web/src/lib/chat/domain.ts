/** A page's site name: its hostname without "www.", or the address as given. */
export const domain = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};
