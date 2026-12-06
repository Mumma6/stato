---
title: Navigation and search
order: 6
description: Help readers move between guides and generated references.
---

## Connected reading

Stato derives the sidebar, breadcrumbs and previous/next links from the same document index. Markdown guides, Schema/HttpApi/RPC references and selected TypeScript references participate together. Set frontmatter `order` to control sibling order; canonical routes break ties.

Directory index pages provide group titles. A directory without an index page appears as a text label in breadcrumbs. All reading links respect the configured deployment `base` and work without JavaScript.

## Find related explanations

Pages with incoming links display Linked from after their main content. It lists the pages that link to the current document, including their descriptions. A generated Schema or API reference can lead readers back to guides that explain how to use it; ordinary Markdown pages work the same way.

Write normal local page links or stable reference links such as [CreateUser](@ref/schema:CreateUser). Stato derives related reading from validated links without extra configuration. Repeated links and heading/query variants appear once per referring page. Self-links, external URLs, images and public downloads are excluded.

Related links follow the sidebar's reading order and respect the deployment base. Production excludes draft sources; development shows them with a Draft label. Editing a link, title or description refreshes related reading automatically. A page with no incoming links has no section. The section works without JavaScript and does not add headings to the table of contents.

## Local search

Follow **Search documentation** in the header to open the page directory. Production builds omit drafts, and development includes preview drafts and updates with the rest of the site. The directory is readable without JavaScript.

Try filtering in [Stato's documentation search](/search/). It searches titles, headings, descriptions and page text in the browser. Every query term must match. Titles and headings rank higher, and results can link directly to a matching heading. Share a query using the `?q=...` address.

Search for [`pageSize`](/search/?q=pageSize) to see its type, whether it is required, and its validation rules. Select the result to open the exact field declaration. You can also search by HttpApi operation ID or parameter name to jump to the endpoint that uses it. Method queries work with empty call parentheses, and a page can declare a qualified name such as `Client.workflow` in a comma-separated `symbols` frontmatter field.

A query with no ordinary results can still lead to a guide or declaration. Try the [misspelled field search](/search/?q=pageSzie). A close match shows the spelling from the reference and links to the declaration. Stato allows one missing, extra, substituted or swapped letter in a word of at least four characters. Other terms must match the same title, section or declaration context. The search keeps your original query, including in the shareable URL.

Sites built with `stato-docs@0.1.0` serve the browsable directory. See [troubleshooting](./troubleshooting.md#markdown-navigation-and-links) if typing has no effect on a site you maintain.

Search is enabled by default and reserves `/search/`. Disable it when supplying your own search page:

```ts
import type { StatoConfig } from "stato-docs"

export default {
  site: { title: "My project" },
  search: false,
} satisfies StatoConfig
```

## Descriptions and discovery

A page's frontmatter description is rendered as its HTML meta description and used in search results. To generate absolute canonical URLs and a sitemap, declare the site's public origin:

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

Use an HTTP(S) origin without a path, query, credentials or fragment. Configure deployment paths with `base`. This generates canonical URLs under `https://example.com/docs/` and a sitemap at `/docs/sitemap.xml`. The sitemap includes published content pages, including references. Search and drafts are excluded. Without `site.url`, Stato does not invent a public origin or emit a sitemap.

Draft previews have `noindex` metadata and omit canonical URLs. Search also uses `noindex`. These settings generate files locally; they never deploy anything.

## Choose groups and reading order

An ordinary Markdown site discovers its pages automatically. Add a directory metadata file when its sidebar needs editorial order:

```ts
import type { StatoConfig } from "stato-docs"

export default {
  site: { title: "My project" },
  navigation: { directoryMetadata: "nav.json", unlisted: "append" },
  shortcuts: [{ title: "API", target: "@ref/schema:Person" }],
} satisfies StatoConfig
```

With a selected Person reference and a docs directory under content, put this in content/docs/nav.json:

```json
{
  "title": "SDK",
  "index": "index",
  "collapsed": true,
  "items": [
    { "section": "Get started", "items": ["introduction"] },
    { "section": "Reference", "items": [{ "directory": "methods" }, "@ref/schema:Person"] }
  ]
}
```

A plain name selects a page relative to the metadata file's directory. Use a canonical route ending in a slash to select a page elsewhere. An `@ref/` identity follows a generated page when its route changes. A directory selector takes one immediate child name. Its contents can follow discovery or use another metadata file. Virtual sections can contain other sections and need no landing page.

| Setting               | Default                               | Behavior                                                                                                                                                      |
| --------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `discover`            | `true`                                | Discover remaining pages and directories. With `false`, the root uses explicit items, and any directory selected explicitly can still discover its own pages. |
| `directoryMetadata`   | Unset                                 | Read the named JSON file alongside content in each directory.                                                                                                 |
| `navigation.items`    | Unset                                 | Set root items inline. Set root items in either the config or root JSON file.                                                                                 |
| `unlisted`            | `"append"`                            | Append remaining entries inside curated directories. Use `"omit"` to leave them out of the tree or `"error"` to reject unplaced published pages.              |
| Directory `title`     | Index title or directory name         | Overrides `navigationTitles` for the directory.                                                                                                               |
| Directory `order`     | Index frontmatter order, then route   | Controls where an automatically discovered directory appears among siblings.                                                                                  |
| Directory `index`     | Canonical directory index, if present | Set a page selector to use another landing page or `false` to leave the directory label unlinked.                                                             |
| Directory `collapsed` | `false`                               | Native disclosure state before reader interaction. Virtual sections default to collapsed. Active ancestors always open.                                       |

Use `navigationTitles` to shorten page labels by canonical route. Page titles and route identities still belong to the document. Explicit order takes precedence over frontmatter `order`. A document or directory may be placed once in the sidebar. Header shortcuts have independent labels and may point to a page already in the tree. Explicitly selecting a draft works in dev and fails in production. The legacy array of `{ title, pages }` groups still works with its existing omission behavior.

Breadcrumbs follow the selected tree. Previous and next links walk that same tree depth first. A published page omitted from the tree remains available directly, in search, in Markdown exports and through internal links. It uses path breadcrumbs and has no previous or next link.

## Share a section

Each page title and section heading has a `#` link to its existing anchor. Hover over a heading or focus the link with your keyboard; narrow and touch layouts show it directly. Follow it to put the section address in the browser, then copy that address, or use your browser's copy-link action. This works without JavaScript.

The same behavior applies to generated Schema, HttpApi and RPC sections. Embedded Schema captions do not add duplicate page anchors. Keep a Markdown fragment stable across title edits with an [explicit heading ID](./writing.md#heading-fragments).

## Read a page as Markdown

To share a page with your editor or assistant, follow **View Markdown** at the end of the article and copy the address from your browser. You can also copy the page text directly. For example, the Markdown version of this guide is at [reading/index.md](/guides/reading/index.md). Source includes, custom components and embedded Schema fields have already been expanded. The API and RPC pages link to their downloadable JSON contracts. Links to individual sections open the corresponding HTML anchor.

The [document index](/llms.txt) lists canonical Markdown addresses, including pages outside the sidebar. Drafts and old route aliases are omitted. During development, pages that depend on a draft become available as Markdown once their linked pages are publishable. On a site served under `/manual/`, the index is at `/manual/llms.txt`. Set `site.url` to include the origin in those links. All these files work on static hosting and require no client JavaScript. Files with non-ASCII text include a UTF-8 signature so browsers can read them when a host omits the charset.

If your project already supplies `public/llms.txt` or its own Markdown at the same paths, set `markdownOutput: false` in `stato.config.ts` to keep serving those files.

### Read an API reference from Python

This example reads the Users API reference with Python's standard library. [Download the script](/examples/read-api.py) and run `python3 read-api.py > users-api.md` to save a copy for your editor.

```python source="public/examples/read-api.py"
```

For another page, use its **View Markdown** address from the site or its entry in [the document index](/llms.txt). Use your own tool's name and version when adapting the reader. For structured request bodies, status codes and response schemas, follow the reference's [OpenAPI download](/reference/users-api/openapi.json).

## Sites without a root page

The logo and links back from search or a missing-page view use a published root page when one exists. Otherwise they use the first page in navigation order. This also applies to sites made entirely from generated references. No additional home setting is needed. It does not create a new page or redirect at `/`; write `content/index.md` when you want an authored root page.

## Read on a smaller screen

On tablets and phones, **On this page** appears before the article body. Open it to jump to a section; it starts collapsed and works with a keyboard without JavaScript. Wide screens keep the same section links beside the article. The Pages menu stays independent.

Wide tables scroll within their own focusable region and keep option names intact. Focus a table or code block and use the arrow keys to scroll horizontally. The page itself keeps its normal reading width.

## Identify the documentation build

Read `stato-site.json` alongside `llms.txt` for the release or preview label, deployment base and recommended entry points. The footer of the official site also shows the release and links to the matching package when built for a release. The [release workflow](https://github.com/Mumma6/stato/actions/workflows/publish-npm.yml) assembles the static docs and npm archive from the same commit.

On the public `workers.dev` site, a browser or curl can request [llms.txt](/llms.txt) and the [generated configuration Markdown](/reference/config/index.md). For default Python clients, use the [Markdown index on GitHub Pages](https://mumma6.github.io/stato/llms.txt) and follow its links to generated references and guides. The `workers.dev` host can return 403 to the default Python user agent. The [Python reader](/examples/read-api.py) uses an explicit client name. See [Markdown publishing](./publishing.md) when configuring a hostname for automated readers.
