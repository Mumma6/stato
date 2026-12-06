---
title: Navigation and search
order: 6
description: Help readers move between guides and generated references.
headingAliases: read-an-api-reference-from-python=read-a-page-as-markdown
---

## Connected reading

Stato derives the sidebar, breadcrumbs and previous/next links from the same document index. Markdown guides, Schema/HttpApi/RPC references and selected TypeScript references participate together. Set frontmatter `order` to control sibling order; canonical routes break ties.

Directory index pages provide group titles. A directory without an index page appears as a text label in breadcrumbs. All reading links respect the configured deployment `base` and work without JavaScript.

## Find related explanations

Pages with incoming links display Linked from after their main content. It lists the pages that link to the current document, including their descriptions. A generated Schema or API reference can lead readers back to guides that explain how to use it; ordinary Markdown pages work the same way.

Write normal local page links or stable reference links such as [CreateUser](@ref/schema:CreateUser). Stato derives related reading from validated links without extra configuration. Repeated links and heading/query variants appear once per referring page. Self-links, external URLs, images and public downloads are excluded.

Related links follow the sidebar's reading order and respect the deployment base. Production excludes draft sources; development shows them with a Draft label. Editing a link, title or description refreshes related reading automatically. A page with no incoming links has no section. The section works without JavaScript and does not add headings to the table of contents.

## Local search

Follow **Search** in the header to open the page directory. Production builds omit drafts, and development includes preview drafts and updates with the rest of the site. The directory is readable without JavaScript.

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

## Edit a guide

In a checkout build, a guide can show **Edit this guide** below the article. Set `guideSource` in `stato.config.ts` for the standard content directory, or set it on a `contentMounts` entry for that package. Supply the repository host's URL prefix through the branch or revision, with no query or fragment. Set `repositoryPath` to the directory that corresponds to the configured content root.

For example, on a GitHub mount whose guides live in `packages/sdk/guides`, use:

```ts
guideSource: {
  baseUrl: "https://github.com/example/project/edit/main/",
  repositoryPath: "packages/sdk/guides",
},
```

Stato appends the encoded source path within the mount. The link follows the file after a move, regardless of the guide URL or deployment base. For a pinned revision, supply the host's read-only URL prefix, such as a GitHub `blob` URL through the commit, and set `mode: "view"` to show **View source**. Each mount opts in independently. Generated references use their own definition and selection links.

## Read a page as Markdown

To share a page with your editor or assistant, follow **View Markdown** at the end of the article and copy the address from your browser. For example, the Markdown version of this guide is at [reading/index.md](/guides/reading/index.md). Source includes, custom components and embedded Schema fields have already been expanded. The API and RPC pages link to their downloadable JSON contracts. Links to individual sections open the corresponding HTML anchor.

In a checkout build with content enhancement enabled, **Copy Markdown** copies the same published content to your clipboard without leaving the article. If the browser denies clipboard access or the Markdown could not be loaded, open **View Markdown** and copy the text manually. **View Markdown** also works with JavaScript disabled.

On a Schema reference built with the local preview, follow **Definition** to the Schema declaration or **Selected in** to the code that includes it in the manual. The page and its Markdown show both links when the author supplies them. The npm release `stato-docs@0.1.7` predates these links.

The [document index](/llms.txt) lists canonical Markdown addresses, including pages outside the sidebar. Drafts and old route aliases are omitted. During development, pages that depend on a draft become available as Markdown once their linked pages are publishable. On a site served under `/manual/`, the index is at `/manual/llms.txt`. Set `site.url` to include the origin in those links. All these files work on static hosting and require no client JavaScript. Files with non-ASCII text include a UTF-8 signature so browsers can read them when a host omits the charset.

For an agent adopting Stato, start with the [Stato site manifest](https://stato-docs.moarte6.workers.dev/stato-site.json). Read the `release` label, choose a task from `entryPoints` and fetch its `markdown` URL relative to the site origin. Use the full index when the task has no entry point. The [Python reader](/examples/read-api.py) fetches the published Users API page and checks its Markdown content type.

If your project already supplies `public/llms.txt` or its own Markdown at the same paths, set `markdownOutput: false` in `stato.config.ts` to keep serving those files.

For structured request bodies, status codes and response schemas, use the reference's [OpenAPI download](/reference/users-api/openapi.json).

## Sites without a root page

The logo and links back from search or a missing-page view use a published root page when one exists. Otherwise they use the first page in navigation order. This also applies to sites made entirely from generated references. No additional home setting is needed. It does not create a new page or redirect at `/`; write `content/index.md` when you want an authored root page.

## Read on a smaller screen

On narrower screens, open **On this page** above the article to jump to a heading. On phones, **Browse docs** opens the page navigation. Both controls work with a keyboard and without JavaScript. Wider screens keep the page navigation and section links beside the article.

Wide tables scroll within their own focusable region and keep option names intact. Focus a table or code block and use the arrow keys to scroll horizontally. The page itself keeps its normal reading width.

## Identify the documentation build

Read the `stato-site.json` alongside the [Markdown index](/llms.txt) for the release or preview label, deployment base and recommended entry points. The footer of the official site also shows the release and links to the matching package when built for a release. The [release workflow](https://github.com/Mumma6/stato/actions/workflows/publish-npm.yml) assembles the static docs and npm archive from the same commit.
