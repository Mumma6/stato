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

Search for [`pageSize`](/search/?q=pageSize) to see its type, whether it is required, and its validation rules. Select the result to open the Schema section that declares the field. You can also search by HttpApi operation ID or parameter name to jump to the endpoint that uses it.

A query with no ordinary results can still lead to a guide or declaration. Try the [misspelled field search](/search/?q=pageSzie). A close match shows the spelling from the reference and links to the declaring section. Stato allows one missing, extra, substituted or swapped letter in a word of at least four characters. Other terms must match the same title, section or declaration context. The search keeps your original query, including in the shareable URL.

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

## Navigation labels

Use navigationTitles in stato.config.ts to label existing directory groups or shorten page labels. Keys are canonical routes, including the trailing slash:

```ts
navigationTitles: {
  "/guides/": "Learn",
  "/guides/getting-started/": "Quick start",
  "/reference/": "Reference",
}
```

This changes navigation labels only; page titles, routes and publication stay unchanged. Targets must identify a published page or directory. Automatic ordering remains controlled by frontmatter order. Directory labels apply to automatic navigation. With explicit groups, each group supplies its own title.

## Choose groups and reading order

Automatic navigation remains the default. To choose which pages appear and their reading order, declare navigation as a list of named groups. Each group contains existing page routes in the order you want:

```ts
import type { StatoConfig } from "stato-docs"

export default {
  site: { title: "My project" },
  navigation: [
    { title: "Start here", pages: ["/", "/guides/getting-started/"] },
    { title: "Learn", pages: ["/guides/writing/", "/guides/configuration/"] },
  ],
  navigationTitles: {
    "/guides/getting-started/": "Quick start",
  },
} satisfies StatoConfig
```

All selected routes must exist in the published index. Groups and page lists must be nonempty; use one level of groups in this first implementation. Selecting the same document twice, even through different reference/route spellings, fails with the configuration file and navigation field. Missing pages, directories without their own page, assets and fragments cannot be selected as pages. Explicitly selecting a draft works in development and fails a production build.

For an already selected generated reference, a stable target such as @ref/schema:CreateUser can replace its route in a group's pages array. This keeps the selection valid when the reference route moves. There is no need to use Effect references when documenting an ordinary Markdown project.

Previous/next links follow the configured page order across groups, using shortened navigation labels where configured. Breadcrumbs for a selected page show its group and full document title; the home document remains a link when one exists. Page headings and routes stay unchanged. All links honor the deployment base and work without JavaScript.

A page omitted from navigation remains published, searchable and reachable through ordinary links and Linked from. It retains canonical path breadcrumbs and has no previous/next links. Related reading lists selected sources first in navigation order, then other published sources in deterministic source order. Navigation controls presentation, not publication. Remove navigation to restore automatic organization and frontmatter order.

## Share a section

Each page title and section heading has a `#` link to its existing anchor. Hover over a heading or focus the link with your keyboard; narrow and touch layouts show it directly. Follow it to put the section address in the browser, then copy that address, or use your browser's copy-link action. This works without JavaScript.

The same behavior applies to generated Schema, HttpApi and RPC sections. Embedded Schema captions do not add duplicate page anchors. Heading text still determines Markdown anchors, so renaming a heading can change incoming section links.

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
