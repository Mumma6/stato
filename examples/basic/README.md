# Basic Stato site

A small Markdown site you can browse on GitHub and use as a starting point for your own documentation.

[stato.config.ts](stato.config.ts) is the site configuration. [content](content/) demonstrates Markdown pages, frontmatter, nested routes, drafts, links and source-backed code. [public](public/) holds static assets. The example uses automatic navigation and no generated references, so ordinary Markdown requires no Effect knowledge.

Create your own site with [`pnpm dlx stato-docs init my-docs`](https://stato-docs.moarte6.workers.dev/guides/getting-started/), then copy the Markdown and static assets you want to keep. The [example configuration](stato.config.ts) shows how the pieces fit together. Its `@stato/core` type import and workspace manifest are for this checkout. In an installed site, import `StatoConfig` from `stato-docs`.

## Verify changes to this example

From the repository root:

```sh
pnpm --filter @stato/basic build
pnpm --filter @stato/basic preview
```

Preview serves existing `dist/` output on port 4173. Reading and navigation work without JavaScript. To generate script-free HTML, set `search: false` and `enhanceContent: false`.
