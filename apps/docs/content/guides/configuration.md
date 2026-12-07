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
npm install -D --save-exact typescript@7.0.2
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

| Option                                   | Default          | Purpose                                                                                                                     |
| ---------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `site.title`                             | Required         | Site identity in headers and page titles.                                                                                   |
| `site.logo`                              | Unset            | Path from the site root to a logo in `public/`.                                                                             |
| `site.projectLink`                       | Unset            | Header link with a label and an absolute HTTP(S) URL.                                                                       |
| `site.footer`                            | Built with Stato | Custom footer text, or `false` to hide the footer.                                                                          |
| `site.url`                               | Unset            | An HTTP(S) origin for canonical URLs and `sitemap.xml`.                                                                     |
| `site.headerAction`, `site.afterArticle` | Unset            | [Add a link](./customization.md#add-a-header-or-article-link) in the header or after an article.                            |
| `site.socialImage`                       | Unset            | Default sharing image for sites with a public origin.                                                                       |
| `contentMounts`                          | None             | Publish package-owned Markdown under selected routes.                                                                       |
| `guideSource`                            | Unset            | [Link a guide to its editable source](./reading.md#edit-a-guide).                                                           |
| `navigationSections`                     | Unset            | [Give sections their own sidebars](./reading.md#give-product-manuals-separate-navigation).                                  |
| `readerMessages`                         | English          | [Translate the shell, search and reference controls](./reading.md#translate-the-reading-controls).                          |
| `declarationCatalog`                     | Unset            | [Publish identities and relationships](./effect-references.md#publish-a-schema-declaration-catalog) for selected contracts. |
| `edition`                                | Unset            | [Identify the documented package, release and language](./compatibility.md#build-an-independently-versioned-manual).        |
| `editionAlternates`                      | Unset            | [Select built editions for alternate-language URLs](./publishing.md#publish-language-and-alternate-urls).                   |
| `contentDir`                             | `"content"`      | Directory containing authored Markdown.                                                                                     |
| `base`                                   | `"/"`            | Deployment path prefix, with leading/trailing slashes.                                                                      |
| `navigation`                             | Automatic        | Discovered pages, co-located directory metadata and optional nested editorial groups.                                       |
| `navigationTitles`                       | `{}`             | Shorter labels for existing page/directory routes.                                                                          |
| `shortcuts`                              | `[]`             | Header links selecting published routes or generated identities.                                                            |
| `entryPoints`                            | `[]`             | Named guide selections for `stato-site.json` and `llms.txt`.                                                                |
| `site.release`                           | Unset            | Optional release/preview label with the npm package and release version.                                                    |
| `aliases`                                | `{}`             | Old portable routes mapped to published canonical routes or stable references.                                              |
| `components`                             | Unset            | Module defining project Markdown components.                                                                                |
| `diagramRenderer`                        | Unset            | Build-only module that renders one fenced language as SVG.                                                                  |
| `markdownOutput`                         | `true`           | Publish a processed Markdown file for each page and a site-wide `llms.txt` index.                                           |
| `search`                                 | `true`           | Generate local search and reserve `/search/`.                                                                               |
| `enhanceContent`                         | `true`           | Enable progressive copy, tab, theme and explorer interactions where used.                                                   |
| `themePicker`                            | `false`          | Show System, Light and Dark choices. Requires `enhanceContent`.                                                             |
| `styles`                                 | `[]`             | Native CSS files appended after the default theme, in order.                                                                |
| `references`                             | Unset            | Module selecting Schemas, HttpApi, RPC, experimental CLI commands or local OpenAPI files.                                   |
| `schemaExplorer`                         | Unset            | Explicit browser-safe original Schema registrations.                                                                        |
| `httpApiExplorer`                        | Unset            | Explicit browser-safe HttpApi client registrations and targets.                                                             |
| `typescriptReferences`                   | `[]`             | Selected `.ts` files with titles, routes and optional page metadata.                                                        |
| `verification`                           | Unset            | Marked-example sources and a type, runtime or combined build gate.                                                          |
| `schemaReferences`                       | Unset            | Legacy alias for `references`; when both are set they must select the same file.                                            |

Use only the options you need. [Navigation](./reading.md), [customization](./customization.md), [Effect references](./effect-references.md) and [verification](./verified-examples.md) provide complete examples. The generated [StatoConfig reference](/reference/config/) comes from the same Schema used for runtime validation.

## Set the social preview image

Set `site.url` to your public HTTP(S) origin. Set `site.socialImage` to an absolute HTTP(S) image URL or a path such as `/cards/default.png` within `public/`. For a site at `https://docs.example.com` with `base: "/manual/"`, that path becomes `https://docs.example.com/manual/cards/default.png`.

Override the default by adding `socialImage` to a guide's frontmatter or to a generated reference selection. The published page title and description supply the card text. Without an image, the page still supplies text metadata and uses the summary card. Without `site.url`, Stato omits the social tags. Drafts omit them as well. A route alias shares the canonical page's metadata. [Open Graph protocol](https://ogp.me/)

## Mount guides from local packages

Add `contentMounts` to your existing `stato.config.ts` to publish Markdown from explicit local directories. For example, from a `docs/` app beside `packages/`, add this field to the site configuration:

```ts
contentMounts: [
  { package: "@example/alpha", directory: "../packages/alpha/guides", route: "/alpha/" },
  { package: "@example/beta", directory: "../packages/beta/guides", route: "/beta/" },
],
```

With a base of `/manual/`, `install.md` in the Alpha directory opens at `/manual/alpha/install/`. The `package` value identifies the owner and scopes explicit guide keys. Keep it stable if the directory moves. Source-relative Markdown links stay within their mount. Use a public route such as `/beta/install/` to link across mounts. Mount directories must exist, and their source trees must be disjoint. The build rejects duplicate output routes and reports both sources.

The standard `contentDir` can still supply site-level guides. If mounts supply all guides, the local content directory can be absent. Use source-relative links for package-owned images and downloads. Put shared assets in the docs app's `public/` directory and reference them by site path. Mounted guides join the shared navigation tree. Set `navigation.directoryMetadata: "nav.json"` in the site configuration to read metadata from the standard content directory and mounted directories. In a mount’s metadata, local page and directory names resolve inside that mount under its public route prefix. Use a canonical route to place a page from another mount. If two metadata files claim the same public directory, the build identifies both files. Mounts without metadata use automatic navigation under the same discovery and unlisted settings.

### Validate metadata for a package

Import `Schema` from your compatible `effect` dependency in `stato.config.ts` and add a decoder to a mount. For example, add `metadataSchema: Schema.Struct({ owner: Schema.Trim.check(Schema.isNonEmpty()) })` to the Alpha mount above. In a guide under that mount, add this frontmatter:

```markdown
---
title: Install Alpha
packageMetadata: {"owner":"Alpha team"}
---
```

Write the value as a JSON object on one line. JSON strings, numbers, booleans, null, arrays and nested objects are available when the mount's schema accepts them. Omitting the line supplies an empty object, so required fields still fail. The schema must decode without external Effect services and return a JSON object. Unknown package fields and built-in frontmatter mistakes fail with the package and guide source in the diagnostic.

Build consumers using `compileSite` from `stato-docs/vite` can read the validated value from `snapshot.index.documents` on each guide's `packageMetadata` field. The reader-facing HTML and Markdown omit those values.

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
