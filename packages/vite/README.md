# @stato/vite

Connect Stato's content, references, UI and theme into development and portable static output.

This package loads configuration and Markdown, reads source-backed code fences, composes optional reference adapters, builds the shared index, highlights code and renders complete HTML. A scoped development session watches dependencies, reloads successful changes and retains the last valid page when compilation fails.

## Normal consumer path

Use the [CLI](../cli/) through `stato dev`, `stato build` and `stato preview`. It supplies the plugin and loads `stato.config.ts`; no Vite config is needed.

## Direct Vite integration

Install the plugin and the compatible Vite version:

```sh
npm install -D @stato/vite vite@8.3.8
```

Add the plugin to `vite.config.ts`:

```ts
import { stato } from "@stato/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [stato()],
})
```

`stato({ configFile: "manual.config.ts" })` selects another site configuration file. The legacy `content` option remains compatible but cannot conflict with `contentDir`. CLI commands deliberately ignore a separate `vite.config.ts`; choose the CLI or direct Vite path.

The public entry also exposes `compileSite`, `SiteCompiler`, `parsePage`, `discoverPages`, `renderPage` and `ContentError` for focused integration work. `SiteCompiler` is a replaceable Effect Service with a Layer; do not duplicate compilation in callers.

## Output and lifecycle

Builds emit directory `index.html` pages, `stato.css`, copied public assets and `404.html`. Optional search/content scripts, API JSON exports and configured-origin sitemaps join that output. Drafts are excluded in production, and at least one page must be published. Dev/preview preserve real missing-page HTTP status codes. Static hosting remains provider-independent.

Vite is an explicit compatible peer. Docgen is an optional peer, loaded only when references or example verification are configured. A plain Markdown installation does not need docgen/doctest. All package entry points resolve built output; build the workspaces before using them locally.

Source fences only read local text; example execution is a separate explicit verification gate. Server/watch resources belong to Effect Scopes and are released on shutdown.

## Work on this package

From the repository root:

```sh
pnpm build
pnpm --filter @stato/vite typecheck
pnpm --filter @stato/vite test
pnpm dev
```

Tests start localhost servers and exercise reload, recovery, builds and cleanup. See [CLI](../../apps/docs/content/guides/cli.md) and [publishing](../../apps/docs/content/guides/publishing.md).
