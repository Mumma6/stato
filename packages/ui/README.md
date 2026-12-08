# @stato/ui

The private workspace for shared documentation components and progressive interactions built directly with Effect UI.

The same `DocumentPage` renders Markdown and generated Schema, HttpApi and RPC references. It composes navigation, TOCs, breadcrumbs, related reading, section links and pagination. Other components provide search, code copying, tabs, Schema validation and bounded HttpApi interactions.

## Use it in an installed site

Install `stato-docs` for the CLI and its reader UI. A Markdown site uses the default components automatically. Register build-time components with `stato-docs/components`. The browser explorer imports below are optional.

## How it fits

Vite supplies validated core documents and compiled reading data. UI renders them through native `effect/ui` model/message/update/view APIs. Browser entry modules mount or hydrate only the needed interactions. Complete reading remains available without JavaScript.

Reusable components belong here; visual defaults belong in [theme](../theme/). Do not build a parallel preview app. Develop through the [docs consumer](../../apps/docs/) and isolated fixtures in [test](test/).

## Workspace entry points

| Export                        | Purpose                                                             |
| ----------------------------- | ------------------------------------------------------------------- |
| `@stato/ui`                   | Shared components, Markdown facts and portable presentation models. |
| `@stato/ui/browser`           | Content enhancement startup used by Vite.                           |
| `@stato/ui/search-browser`    | Search-page hydration startup used by Vite.                         |
| `@stato/ui/explorer`          | Explicit browser-safe Schema registration with `schemaExplorer`.    |
| `@stato/ui/http-api-explorer` | Explicit typed request registration with `httpApiExplorer`.         |

Use `stato-docs/explorer` and `stato-docs/http-api-explorer` when registering interactions in an installed site. The Schema form engine is internal. It supports selected scalar and object shapes, with a JSON-editor fallback for complex input.

## Work on this package

From the repository root:

```sh
pnpm build
pnpm --filter @stato/ui typecheck
pnpm --filter @stato/ui test
pnpm dev
```

Tests use native Scene/Play and SSR/hydration utilities. Inspect named controls, keyboard behavior and script-free reading after UI changes. The effect/ui APIs in the pinned Effect 4.2.1 package are marked unstable; use the pinned upstream guide and verify static rendering, browser hydration and keyboard interaction when upgrading.

Read [content components](https://stato-docs.moarte6.workers.dev/guides/components/), [Schema Explorer](https://stato-docs.moarte6.workers.dev/guides/schema-references/) and [HttpApi interactions](https://stato-docs.moarte6.workers.dev/guides/http-api/) before using advanced entry points.
