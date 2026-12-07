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

## Give product manuals separate navigation

After you have mounted packages or grouped guides, set `navigationSections` in the site configuration to choose which existing top-level navigation trees get their own sidebars. Each section has an `id`, a reader-facing `title` and a canonical `root` such as `/sdk/`. Choose a published top-level page or a directory with a published landing page. Use directory navigation metadata to order and title the pages it contains. The deployment base is separate from the root selector.

```ts
navigationSections: [
  { id: "sdk", title: "SDK", root: "/sdk/" },
  { id: "operations", title: "Operations", root: "/operations/" },
],
```

Open a guide directly under one of the selected trees and check the highlighted section link, sidebar, breadcrumbs and Previous and Next links. The last guide in a section has no Next link into another product. Link across sections explicitly in Markdown or use the header's section links. Unassigned pages keep the shared navigation and header shortcuts. Adding a section does not change guide URLs or create an edition. A page keeps one placement in the navigation tree.

## Share a section

Each page title and section heading has a `#` link to its existing anchor. Hover over a heading or focus the link with your keyboard; narrow and touch layouts show it directly. Follow it to put the section address in the browser, then copy that address, or use your browser's copy-link action. This works without JavaScript.

The same behavior applies to generated Schema, HttpApi and RPC sections. Embedded Schema captions do not add duplicate page anchors. Keep a Markdown fragment stable across title edits with an [explicit heading ID](./writing.md#heading-fragments).

## Edit a guide

A guide can show **Edit this guide** below the article. Set `guideSource` in `stato.config.ts` for the standard content directory, or set it on a `contentMounts` entry for that package. Supply the repository host's URL prefix through the branch or revision, with no query or fragment. Set `repositoryPath` to the directory that corresponds to the configured content root.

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

With content enhancement enabled, **Copy Markdown** copies the same published content to your clipboard without leaving the article. If the browser denies clipboard access or the Markdown could not be loaded, open **View Markdown** and copy the text manually. **View Markdown** also works with JavaScript disabled.

On a Schema reference, follow **Definition** to the Schema declaration or **Selected in** to the code that includes it in the manual. The page and its Markdown show both links when the author supplies them. Source links are available from Stato 0.1.8.

The [document index](/llms.txt) lists canonical Markdown addresses, including pages outside the sidebar. Drafts and old route aliases are omitted. During development, pages that depend on a draft become available as Markdown once their linked pages are publishable. On a site served under `/manual/`, the index is at `/manual/llms.txt`. Set `site.url` to include the origin in those links. All these files work on static hosting and require no client JavaScript. Files with non-ASCII text include a UTF-8 signature so browsers can read them when a host omits the charset.

For an agent adopting Stato, start with the [Stato site manifest](https://stato-docs.moarte6.workers.dev/stato-site.json). Read the `release` label, choose a task from `entryPoints` and fetch its `markdown` URL relative to the site origin. Use the full index when the task has no entry point. The [Python reader](/examples/read-api.py) fetches the published Users API page and checks its Markdown content type.

If your project already supplies `public/llms.txt` or its own Markdown at the same paths, set `markdownOutput: false` in `stato.config.ts` to keep serving those files.

For structured request bodies, status codes and response schemas, use the reference's [OpenAPI download](/reference/users-api/openapi.json).

## Read a declaration and its relationships

Set `declarationCatalog: { package: "@example/users", release: "1.0.0" }` in `stato.config.ts` and select the package's references. Build and preview the site. The preview's `stato-site.json` advertises `declarationDiscovery` when a package release is known. Each lookup reads that manifest and one static JSON file. The result gives a canonical HTML citation, declaration evidence and a bounded set of direct relationships. Once you have the manifest, you can reuse it for another lookup.

For a project with an RPC group published as `Users` and a unary method named `FindUser`, download the [Python declaration reader](/examples/read-declaration.py). Run it from your download directory with Python 3 and the preview's manifest URL, including its deployment base:

```sh
python3 read-declaration.py http://localhost:4173/manual/stato-site.json \
  @example/users 1.0.0 rpc Users --part method FindUser --side encoded
```

Open the citation in a browser to read the method in context. An `rpc-error` edge can cite the application's declared failure even when the OpenRPC artifact omits it. Its evidence records where that fact came from. A Schema field lookup also needs its side. Use `--side encoded --part field fieldName` for encoded input.

Version 1 uses the exact package, release, kind, name, ordered path and side. Form the row string as compact UTF-8 JSON for `[package, kind, name, [[partKind, partKey], ...], side]`. Hash the compact UTF-8 JSON array `[release, rowString]` with SHA-256 and append `<lowercase hex>.json` to the advertised directory. Other clients can use the same lookup without Python. A host may cache the content-addressed directory as immutable and revalidate the manifest to discover a newer build.

Each result is at most 12 KiB, with up to 16 direct incoming or outgoing edges. Read `coverage` for omitted edges or details available only in the full `declarationCatalog`. The catalog also covers selections without a known release. For an ambiguous name, identify the exact kind, path and side before lookup. A 404 means the exact key is absent from this scope or outside its discovery coverage. Compare the earlier and current release manifests and catalogs to tell whether a declaration was withdrawn. The static files do not infer runtime behavior.

## Sites without a root page

The logo and links back from search or a missing-page view use a published root page when one exists. Otherwise they use the first page in navigation order. This also applies to sites made entirely from generated references. No additional home setting is needed. It does not create a new page or redirect at `/`; write `content/index.md` when you want an authored root page.

## Read on a smaller screen

On narrower screens, open **On this page** above the article to jump to a heading. On phones, **Browse docs** opens the page navigation. Both controls work with a keyboard and without JavaScript. Wider screens keep the page navigation and section links beside the article.

Wide tables scroll within their own focusable region and keep option names intact. Focus a table or code block and use the arrow keys to scroll horizontally. The page itself keeps its normal reading width.

## Search within long guides and references

A query can return several sections from the same guide or reference. Each result shows the section or declaration name, a short excerpt from the matching section and a link into the article. Search for a qualified identifier such as `Sdk.call3` to give its declaration priority over a prose mention. If there are no literal matches, the search can offer labeled close matches for a single misspelling in a named section or identifier. Numeric identifier parts stay exact.

The search page includes a browsable page list. JavaScript loads searchable text only after you enter a query. When the query narrows the possible matches, the browser fetches only the relevant index files. Broader queries and close-match recovery can fetch more files. If loading fails, use **Retry search** or follow a link in the page list. The page list works without JavaScript.

Serve the complete build output under its configured base, including `_stato-search/`. Search artifacts use a build fingerprint in their paths and can be cached as immutable files. A fresh search page points to the files for its own build. Set `search: false` to omit both the search page and its index files.

## Open search with the keyboard

Press **Ctrl+K** or **Command+K** on an enhanced article to open its search page and focus the search field. Search stays in the current edition and starts with the article's section if it has one. Stato leaves the shortcut alone while you edit text, compose input, hold an additional modifier or use a control that already handled the key.

Press **Escape** from the shortcut search or use the browser's **Back** command to return to the guide. The normal **Search** link also works on mobile and with JavaScript disabled.

## Search one edition or search more broadly

Each edition's search starts with its own classified records. Open **Search scope** to enter a mounted package name or a configured section ID. The page shows its current package, release and language. Identifiers keep their published spelling across languages, and matching results show their package, section, release and language when available.

To compare releases or languages at the same origin, select **Search other editions**. Stato reads the composed edition catalog and searches the available indexes that match the filters you enter. For example, `?q=Sdk.call3&wider=1&locale=sv` searches the Swedish editions of the composed manual. You can also use `package`, `section` and `release` in the URL. Scope changes stay in browser history and can be bookmarked. A missing scope reports that no index matches, without showing results from a different scope.

Build and compose each participating edition with search enabled. Older frozen editions can still appear in the edition directory. They participate in wider search only if their published artifact advertises a compatible search index.

## Translate the reading controls

Set `readerMessages` in `stato.config.ts` to translate the common navigation, search, missing-page text, reference labels and reader controls. The following example changes a few labels to Swedish.

```ts
import type { StatoConfig } from "stato-docs"

export default {
  site: { title: "Min handbok" },
  readerMessages: {
    locale: "sv",
    shell: {
      skipToContent: "Hoppa till innehållet",
      siteHome: "Startsida för {site}",
      search: "Sök",
      searchDocumentation: "Sök i dokumentationen",
    },
    navigation: {
      browse: "Bläddra i dokumentationen",
      pages: "Dokumentationssidor",
      onThisPage: "På den här sidan",
    },
    references: { fields: "Fält", required: "Obligatoriskt" },
    enhancements: {
      validateInput: "Kontrollera indata",
      copy: { copyCode: "Kopiera kod" },
    },
    search: {
      label: "Sök sidor",
      noResults: "Inga matchande sidor.",
      results: { one: "{count} träff", other: "{count} träffar" },
    },
    notFound: {
      heading: "Sidan gick inte att hitta.",
      back: "Tillbaka till dokumentationen",
    },
  },
} satisfies StatoConfig
```

Open a guide, the search page and a missing URL in preview. The `shell`, `navigation`, `search` and `notFound` groups cover the public shell and landmarks, breadcrumbs and reading controls, search labels and result announcements, and 404 links and instructions. Omitted labels retain their English wording. Use the same value wherever a control shares one visible and accessible label.

Use a canonical BCP 47 locale such as `sv` or `sv-SE`. Search counts use locale-aware number formatting and cardinal plurals. A custom result or close-match template supplies `one` and `other`, with optional `zero`, `two`, `few` and `many`. Exact zero uses `zero` when supplied. Missing categories use `other`. An untouched English count keeps English plural rules. Every supplied count template contains exactly one `{count}`. The `shell.siteHome`, `shell.docsFor`, `search.showingFirst` and `search.matched` templates require `{site}`, `{title}`, `{limit}` and `{term}` respectively. The build reports unknown keys, empty labels and invalid placeholders.

Routes, heading IDs, authored titles and software identifiers stay the same. The message locale controls formatting in these controls. Translate the authored guides separately. The **Linked from** panel and its draft badge currently use English labels.

Use `readerMessages.references` for generated reference headings and labels in HTML and published Markdown. Use `readerMessages.enhancements` for theme, tabs, clipboard feedback, Schema validation and HTTP request controls. Omitted labels fall back to English. Authored descriptions and titles, protocol data, identifiers and heading IDs retain their original values. Diagnostic details supplied by Effect or an imported contract keep their source wording.

## Switch languages within a release

Publish each language at its own base and set the same `edition.package` and `edition.release` for translations. Give equivalent guides the same `guideKey` in frontmatter. Their file names, titles and public paths can differ. Build each edition and run `stato compose-editions`. On a guide, open **Other documentation editions**, then choose the language under **Languages for** the release you are reading. The options work without JavaScript.

If the language edition is missing for that release, the chooser says **Edition unavailable for this release**. If the edition exists without the matching guide key, it says **Translation unavailable**. Both offer a link back to the guide you came from in the same release. The version links above the language choices let you switch releases explicitly.

To track translation freshness, set `sourceRevision` on the source guide to an opaque, nonempty revision ID without spaces. Record the reviewed ID as `translatedFromRevision` on the translated guide, alongside the source's `translatedFromLocale`. For example, an English guide could record `sourceRevision: install-2026-12-07`, while the Swedish guide records `translatedFromLocale: en` and `translatedFromRevision: install-2026-12-07`. Bump the source ID when a change requires translation review. The chooser flags the translation if the keyed source in the same release reports a different ID. Without both IDs it does not infer a stale translation.

## Identify the documentation build

Read the `stato-site.json` alongside the [Markdown index](/llms.txt) for the release or preview label, deployment base and recommended entry points. The footer of the official site also shows the release and links to the matching package when built for a release. The [release workflow](https://github.com/Mumma6/stato/actions/workflows/publish-npm.yml) assembles the static docs and npm archive from the same commit.

## Browse a large manual

Open **Documentation pages** from the sidebar to browse the complete navigation tree. When the current sidebar scope has more than 96 pages and groups combined, the article sidebar shows the current path and nearby links. The directory preserves the full published navigation order, including sections outside the current sidebar scope. Its groups open with the keyboard and work with JavaScript disabled.

## Find documentation for an installed release

Use the `stato` CLI from the same package version that built the manual. Run these commands from a project with that CLI installed. Replace the illustrative host, package, documented release and locale with the values from the manual's edition catalog.

```sh
npx --no-install stato discover https://docs.example.com/stato-editions.json \
  --edition-package @example/sdk --release 1.2.0 --locale en \
  --query 'FindUser'
```

The command prints JSON with the edition, up to 30 task entry points, the scoped Markdown index and up to 30 search results. The result URLs include the same heading anchors and ranking as search in that edition. Follow each path relative to the manifest's origin. Use `--section` for one configured navigation section or `--package` for one content owner. Omit `--query` to read discovery metadata without loading search shards.

For a standalone manual, give the URL of its `stato-site.json`, including its deployment base, and omit the edition selectors. A composed catalog reports a missing or legacy edition explicitly and returns a recovery link to the edition directory. An archived indexed edition keeps its original results and also provides that recovery link. If an edition was built with search or Markdown output disabled, the corresponding discovery capability reports `disabled` or omits the Markdown index.
