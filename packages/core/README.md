# @stato/core

The private, renderer-independent workspace shared by Markdown guides and generated references. The published `stato-docs` package exposes consumer configuration types from this workspace.

Core defines configuration and content models, derives file routes, validates document/reference links and publication, and builds the central document index. Reading projections supply navigation, breadcrumbs, previous/next pages, related reading and a real published home page.

## When to use it

Install `stato-docs` in the docs project. Import its configuration type to check your site options in the editor:

```ts
import type { StatoConfig } from "stato-docs"

export default {
  site: { title: "My project" },
} satisfies StatoConfig
```

Other workspaces use the `@stato/core` entry point to decode configuration and metadata, build the shared index and project navigation. Effects remain lazy until the application boundary runs them.

## Boundaries

Models and runtime boundaries use Effect Schema. Core owns shared facts, not Markdown ASTs, filesystems, DOM, styles or rendering. It imports no Effect UI or Vite code. Search and docgen consume these same models rather than defining another content index.

## Work on this package

From the repository root:

```sh
pnpm --filter @stato/core build
pnpm --filter @stato/core typecheck
pnpm --filter @stato/core test
```

See [setup](../../README.md) and [configuration](https://stato-docs.moarte6.workers.dev/guides/configuration/).
