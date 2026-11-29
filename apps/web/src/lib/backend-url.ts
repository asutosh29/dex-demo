const BACKEND_URL = (
  import.meta.env.VITE_BACKEND_URL || "http://localhost:8787"
).replace(/\/+$/, "");

/** Join a path onto the backend URL, whether or not VITE_BACKEND_URL ends with a slash. */
export function backendUrl(path: string): string {
  return `${BACKEND_URL}/${path.replace(/^\/+/, "")}`;
}
