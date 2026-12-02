# Dex browser extension

The WXT extension opens an overlay on the active tab so you can save that page to a Dex collection. It uses the Dex web account and backend.

Set `WXT_BACKEND_URL=http://localhost:8787` and `WXT_FRONTEND_URL=http://localhost:5173` in `apps/extension/.env.local`, then run `pnpm --filter dex dev` from the repository root. In Chrome, use **Load unpacked** and select `apps/extension/.output/chrome-mv3-dev/`. Open the overlay with the extension button or **Ctrl+Shift+X** (**Cmd+Shift+X** on macOS).

[Extension build and Firefox commands](../../docs/DEVELOPMENT.md#extension-development)
