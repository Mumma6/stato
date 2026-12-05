# @stato/core

The renderer-independent foundation shared by Markdown guides and generated references.

Core defines configuration and content models, derives file routes, validates document/reference links and publication, and builds the central document index. Reading projections supply navigation, breadcrumbs, previous/next pages, related reading and a real published home page.

## When to use it

Most consumers use its configuration type and let the CLI build the site:

```ts
import type { StatoConfig } from "@stato/core"

export default {
  site: { title: "My project" },
} satisfies StatoConfig
```

Advanced integrations can use `decodeConfig`, `decodePageMetadata`, `buildDocumentIndex`, `pageNavigationFor`, `linkedFromFor` and `homePageFor` through the public entry point. Effects remain lazy until the application boundary runs them.

## Boundaries

Models and runtime boundaries use Effect Schema. Core owns shared facts, not Markdown ASTs, filesystems, DOM, styles or rendering. It imports no Effect UI or Vite code. Search and docgen consume these same models rather than defining another content index.

## Work on this package

From the repository root:

```sh
pnpm --filter @stato/core build
pnpm --filter @stato/core typecheck
pnpm --filter @stato/core test
```

See [setup](../../README.md) and [configuration](../../apps/docs/content/guides/configuration.md).
