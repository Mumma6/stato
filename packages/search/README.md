# @stato/search

A private workspace for pure local search over Stato's published document index. The engine is bundled with `stato-docs`.

Markdown and generated references share one projection of titles, descriptions, headings and reading text. Production drafts are excluded before this package sees them. Results rank title/heading matches ahead of body matches, require every query term, and may link directly to a heading.

## Workspace use

Given a validated core index:

```ts
import type { DocumentIndex } from "@stato/core"
import { createSearchIndex, searchDocuments } from "@stato/search"

const findPages = (index: DocumentIndex, query: string) => {
  const entries = createSearchIndex(index, "/docs/")

  return searchDocuments(entries, query)
}
```

Search is enabled by default in consumer sites. Vite generates the search page and UI owns the input, URL state and result display. See [the search guide](../../apps/docs/content/guides/reading.md#local-search) for configuration and behavior in the npm release.

## Scope

This package has no DOM, Effect UI, filesystem, network or independent content discovery. It scans a small in-memory corpus. Fuzzy matching, a search dialog and large-site indexing are future work.

## Work on this package

From the repository root:

```sh
pnpm build
pnpm --filter @stato/search typecheck
pnpm --filter @stato/search test
```

See [navigation and search](../../apps/docs/content/guides/reading.md).
