---
title: Site configuration
description: Set site identity and choose the capabilities your project needs.
order: 3
---

For project logos, header links and footers, see [Customize the theme](./customization.md#put-your-project-in-the-header). To preserve old URLs when moving pages, see [Keep existing bookmarks working](./writing.md#keep-existing-bookmarks-working).

## Define the site

Edit `stato.config.ts` in the project root. Add the configuration type to get editor completion and type checking:

```ts
import type { StatoConfig } from "stato-docs"

export default {
  site: { title: "My project" },
} satisfies StatoConfig
```

Only `site.title` is required. The CLI loads this file directly and supplies the Vite integration. You do not need a separate Vite config or an Effect program to configure a normal site.

Stato validates the configuration on every build and reports unknown fields, including nested misspellings.

## Check configuration with TypeScript

The starter includes TypeScript. In an existing project, add the compatible compiler if needed:

```sh
npm install -D typescript@7.0.2
npm pkg set "scripts.typecheck=tsc --noEmit"
```

Add a `tsconfig.json` if you do not already have one:

```json
{
  "compilerOptions": {
    "target": "ES2024",
    "module": "NodeNext",
    "strict": true,
    "exactOptionalPropertyTypes": true,
    "skipLibCheck": true,
    "types": []
  },
  "include": ["stato.config.ts"]
}
```

Run `npm run typecheck` to check the configuration. When you add Effect definitions, a reference selection or browser registrations, include those files too. If the site lives in an existing TypeScript project, keep its compiler configuration and add the Stato files to its include list.

`defineConfig(config)` returns the supplied object unchanged and preserves its inferred literal types. Use `satisfies StatoConfig` for excess-property checking in your editor. Dev, check and build decode the configuration with Schema, reject unknown fields and validate file, route and reference selections where they are used.

## Available options

All paths below resolve from the project root.

| Option                 | Default          | Purpose                                                                               |
| ---------------------- | ---------------- | ------------------------------------------------------------------------------------- |
| `site.title`           | Required         | Site identity in headers and page titles.                                             |
| `site.logo`            | Unset            | Path from the site root to a logo in `public/`.                                       |
| `site.projectLink`     | Unset            | Header link with a label and an absolute HTTP(S) URL.                                 |
| `site.footer`          | Built with Stato | Custom footer text, or `false` to hide the footer.                                    |
| `site.url`             | Unset            | An HTTP(S) origin for canonical URLs and `sitemap.xml`.                               |
| `contentDir`           | `"content"`      | Directory containing authored Markdown.                                               |
| `base`                 | `"/"`            | Deployment path prefix, with leading/trailing slashes.                                |
| `navigation`           | Automatic        | Discovered pages, co-located directory metadata and optional nested editorial groups. |
| `navigationTitles`     | `{}`             | Shorter labels for existing page/directory routes.                                    |
| `shortcuts`            | `[]`             | Header links selecting published routes or generated identities.                      |
| `entryPoints`          | `[]`             | Named guide selections for `stato-site.json` and `llms.txt`.                          |
| `site.release`         | Unset            | Optional release/preview label with the npm package and release version.              |
| `aliases`              | `{}`             | Old portable routes mapped to published canonical routes or stable references.        |
| `components`           | Unset            | Module defining project Markdown components.                                          |
| `diagramRenderer`      | Unset            | Build-only module that renders one fenced language as SVG.                            |
| `markdownOutput`       | `true`           | Publish a processed Markdown file for each page and a site-wide `llms.txt` index.     |
| `search`               | `true`           | Generate local search and reserve `/search/`.                                         |
| `enhanceContent`       | `true`           | Enable progressive copy, tab, theme and explorer interactions where used.             |
| `themePicker`          | `false`          | Show System, Light and Dark choices. Requires `enhanceContent`.                       |
| `styles`               | `[]`             | Native CSS files appended after the default theme, in order.                          |
| `references`           | Unset            | Definition-only module selecting Schema, HttpApi or RPC references.                   |
| `schemaExplorer`       | Unset            | Explicit browser-safe original Schema registrations.                                  |
| `httpApiExplorer`      | Unset            | Explicit browser-safe HttpApi client registrations and targets.                       |
| `typescriptReferences` | `[]`             | Selected `.ts` files with titles, routes and optional page metadata.                  |
| `verification`         | Unset            | Marked-example sources and a type, runtime or combined build gate.                    |
| `schemaReferences`     | Unset            | Legacy alias for `references`; when both are set they must select the same file.      |

Use only the options you need. [Navigation](./reading.md), [customization](./customization.md), [Effect references](./effect-references.md) and [verification](./verified-examples.md) provide complete examples. The generated [StatoConfig reference](/reference/config/) comes from the same Schema used for runtime validation.

## Upgrade programmatic navigation consumers

Existing `stato.config.ts` arrays of titled groups continue to load. If your code reads the result of `compileSite` from `stato-docs/vite`, `index.navigation` now contains recursive `NavigationNode` values. Traverse each node and then its `children` to preserve the sidebar's reading order. A node with a `route` links to the document at that placement. Carry ancestor nodes during traversal to render breadcrumbs. The shared tree gives directories and virtual groups an explicit identity and disclosure state.

## Deployment base

For a site mounted at `/docs/`:

```ts
import type { StatoConfig } from "stato-docs"

export default {
  site: {
    title: "My project",
    url: "https://example.com",
  },
  base: "/docs/",
} satisfies StatoConfig
```

`site.url` is an origin without a path, query, credentials or fragment. `base` holds the deployment path and uses portable path segments. Stato applies it to navigation, styles, assets and local links. Write `/install/` in Markdown rather than repeating `/docs/` there.

Canonical URLs and the sitemap are generated only when `site.url` is set. This example produces URLs under `https://example.com/docs/` and a sitemap at `/docs/sitemap.xml`. It does not deploy anything.

## Search and script-free output

Search runs locally and is enabled by default. Filtering needs JavaScript; its initial page directory remains readable without it. Search text lives in `?q=...`, so searches can be shared and reloaded.

For output with no browser scripts, disable both independent enhancements:

```ts
import type { StatoConfig } from "stato-docs"

export default {
  site: { title: "My project" },
  search: false,
  enhanceContent: false,
} satisfies StatoConfig
```

Reading, navigation, highlighted code, static references and all tab panels remain available. Interactive explorers require content enhancement and an explicit browser module.

## Development feedback

Content, public assets, source-backed code, styles and imported configuration/reference dependencies participate in reload. Valid changes refresh the page. A failed compilation names its source and retains the last successful page with an error overlay; fixing the file recovers the preview.

For direct Vite integration or working on another project directory, see the [CLI and Vite guide](./cli.md). To serve generated files, continue to [publishing](./publishing.md).

## Markdown component module

Set `components` to the project-relative path of a module exporting named [project components](./components.md#project-components).
