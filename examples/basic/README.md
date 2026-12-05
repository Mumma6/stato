# Basic Stato site

A small consumer project for repository visitors to read, copy and optionally run.

[stato.config.ts](stato.config.ts) is the site configuration. [content](content/) demonstrates Markdown pages, frontmatter, nested routes, drafts, links and source-backed code. [public](public/) holds static assets. The example uses automatic navigation and no generated references, so ordinary Markdown requires no Effect knowledge.

To use this structure in your own project, follow [getting started](../../apps/docs/content/guides/getting-started.md), then copy the Markdown and configuration you want to keep. The example's workspace manifest is for repository development.

## Inspect the example in this repository

From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @stato/basic dev
```

Dev uses port 5175. Root `pnpm dev` starts Stato docs only.

To inspect static output:

```sh
pnpm --filter @stato/basic build
pnpm --filter @stato/basic preview
```

Preview serves existing `dist/` output on port 4173; rebuild after editing. Reading and native navigation work without JavaScript. Search filtering and copy controls are optional enhancements. To generate script-free HTML, set `search: false` and `enhanceContent: false`.
