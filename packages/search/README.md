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

Search is enabled by default in consumer sites. Vite generates the search page and UI owns the input, URL state and result display. See [the search guide](https://stato-docs.moarte6.workers.dev/guides/reading/#local-search) for configuration and behavior in the npm release.

## Scope

The engine also indexes field declarations, operation identifiers and page symbols. A matching declaration can link directly to the field or operation. A close spelling can produce a suggestion when ordinary results are empty. The pure matcher ranks entries in memory. A production search page fetches a manifest and the relevant shards from the static build. The search reader accepts a replaceable JSON loader, so the browser and the CLI can query the same index.

## Work on this package

From the repository root:

```sh
pnpm build
pnpm --filter @stato/search typecheck
pnpm --filter @stato/search test
```

See [navigation and search](https://stato-docs.moarte6.workers.dev/guides/reading/).
