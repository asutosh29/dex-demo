# Dex browser extension

From the repository root, copy the local environment sample:

```bash
cp apps/extension/sample.env apps/extension/.env.local
```

The sample points to the local Dex API and web app. Start those services using the
[Development Guide](../../docs/DEVELOPMENT.md), then run `pnpm dev` from
`apps/extension`.
