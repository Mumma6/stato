# @stato/ui

Shared documentation components and progressive interactions built directly with Effect UI.

The same `DocumentPage` renders Markdown and generated Schema, HttpApi and RPC references. It composes navigation, TOCs, breadcrumbs, related reading, section links and pagination. Other components provide search, code copying, tabs, Schema validation and bounded HttpApi interactions.

## How it fits

Vite supplies validated core documents and compiled reading data. UI renders them through native `effect/ui` model/message/update/view APIs. Browser entry modules mount or hydrate only the needed interactions. Complete reading remains available without JavaScript.

Reusable components belong here; visual defaults belong in [theme](../theme/). Do not build a parallel preview app. Develop through the [docs consumer](../../apps/docs/) and isolated fixtures in [test](test/).

## Entry points

| Export                        | Purpose                                                             |
| ----------------------------- | ------------------------------------------------------------------- |
| `@stato/ui`                   | Shared components, Markdown facts and portable presentation models. |
| `@stato/ui/browser`           | Content enhancement startup used by Vite.                           |
| `@stato/ui/search-browser`    | Search-page hydration startup used by Vite.                         |
| `@stato/ui/explorer`          | Explicit browser-safe Schema registration with `schemaExplorer`.    |
| `@stato/ui/http-api-explorer` | Explicit typed request registration with `httpApiExplorer`.         |

The bounded Schema form engine supports selected scalar/object shapes and a JSON-editor fallback for complex input. It is an internal foundation, not a separately published form library.

## Work on this package

From the repository root:

```sh
pnpm build
pnpm --filter @stato/ui typecheck
pnpm --filter @stato/ui test
pnpm dev
```

Tests use native Scene/Play and SSR/hydration utilities. Inspect named controls, keyboard behavior and script-free reading after UI changes. Effect UI ships inside the experimental pinned Effect 4.2.0 package; use the pinned upstream guide and verify static rendering, browser hydration and keyboard interaction when upgrading.

Read [content components](../../apps/docs/content/guides/components.md), [Schema Explorer](../../apps/docs/content/guides/schema-references.md) and [HttpApi interactions](../../apps/docs/content/guides/http-api.md) before using advanced entry points.
