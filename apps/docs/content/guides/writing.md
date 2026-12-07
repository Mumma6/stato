---
title: Writing pages
description: Use Markdown files, frontmatter and normal links to build your documentation.
order: 2
---

## Start with a useful page

If you are updating an existing site, open the project's `content/` folder and find the `.md` file with the page title you see on the site. Some projects choose a different folder in `stato.config.ts` with `contentDir`. Edit the text below the second `---` line in a text editor or your repository's web editor. Save through your team's usual workflow. Readers see the change after the site is rebuilt and published.

To add a page, create `content/install.md`. The lines between the two `---` markers are called _frontmatter_. Only the title is required:

```md
---
title: Installation
---

## Install the handbook

In the project directory, run `npm install`.

## Check the result

Run `npm run dev` and open the local address. Select **Installation** in the sidebar.
```

Add an optional `guideKey: install` to help `check-urls` identify a guide after a file move. Use lowercase letters and digits, with single hyphens between groups. Keys must be unique within their owning package, or among the site’s unmounted guides. Add the key before saving your bookmark baseline, and keep it when you move the file. The file path still determines the URL. Use a route alias to keep the old address working.

Stato renders the frontmatter title as the page's main heading. Use `##` and `###` for sections; these also appear in the table of contents.

## Frontmatter fields

| Field                                            | Required | Meaning                                                                                                                     |
| ------------------------------------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------- |
| `title`                                          | Yes      | A nonempty page title, used in the page and navigation.                                                                     |
| `description`                                    | No       | The introduction, HTML description and search-result context.                                                               |
| `order`                                          | No       | A finite number controlling automatic sibling order; lower numbers come first.                                              |
| `symbols`                                        | No       | Comma-separated software identifiers that describe this page, such as `Client.workflow`.                                    |
| `headingAliases`                                 | No       | Comma-separated `old-id=current-id` pairs that preserve section bookmarks.                                                  |
| `tocTitleId`                                     | No       | One legacy fragment for the table of contents on a page with section headings.                                              |
| `layout`                                         | No       | Set `landing` for a wide, single-column page without reading navigation.                                                    |
| `guideKey`                                       | No       | Stable identity for a guide across file moves and documentation editions.                                                   |
| `socialImage`                                    | No       | Override the [site’s sharing image](./configuration.md#set-the-social-preview-image) for this guide.                        |
| `sourceRevision`                                 | No       | Revision of a keyed guide used to check translation freshness.                                                              |
| `translatedFromLocale`, `translatedFromRevision` | No       | Supply both on a keyed translation. See [language editions](./reading.md#switch-languages-within-a-release).                |
| `packageMetadata`                                | No       | One-line JSON object validated by the owning [mount’s metadata schema](./configuration.md#validate-metadata-for-a-package). |
| `draft`                                          | No       | `true` previews an unpublished page; omission means published.                                                              |

Use flat key/value fields, explicit `true` or `false`, and numeric order values. Unknown fields and invalid values fail with the owning file and field.

## Build a landing page

For a project overview or a landing page, set `layout: landing` in its frontmatter. The page keeps the site header, Markdown components and validated links in a wide, single-column layout. Add clear links into your guides in the page body. Pages with no layout use the regular documentation layout with sidebar and table of contents.

## File routes

Routes come from files, relative to the content root:

| File                           | Route                 |
| ------------------------------ | --------------------- |
| `content/index.md`             | `/`                   |
| `content/install.md`           | `/install/`           |
| `content/guides/index.md`      | `/guides/`            |
| `content/guides/first-page.md` | `/guides/first-page/` |

Use letters, numbers, underscores and hyphens in path segments. `guide.md` and `guide/index.md` would claim the same route and cannot coexist. The deployment prefix belongs in [base configuration](./configuration.md#deployment-base), not in filenames.

## Reuse a local Markdown partial

Save shared prose in a file ending in `.partial.md` within the guide's content root or mount. Include it with a standalone directive. For example, in `content/install.md`, add:

```md
::Include{source="./shared/prerequisites.partial.md"}
```

Stato inserts the blocks before allocating heading IDs. The included headings join the guide's outline, and repeated headings follow normal anchor numbering. An anchor-only link such as `#setup-2` targets the final guide. Relative links and images resolve from the partial's directory. Use `.md` links for other source files. Mounted image and download paths use the usual mount asset rules. In the standard content root, put public assets in the site's `public/` tree.

Partials can include other partials inside the same content root. They have no standalone routes or frontmatter. Absolute paths, cross-root paths and symlinks are rejected. Circular includes and broken links identify the include chain. Editing shared prose refreshes every consuming guide in dev.

## Link pages and sections

Use a Markdown source path when linking another authored page:

```md
[Installation](./install.md)
[First guide](./guides/first-page.md#check-the-result)
[This section](#link-pages-and-sections)
```

Paths ending in `.md` resolve from the referring source file. Other local URLs resolve from the current page route. Root-relative links such as `/install/` are site-local: Stato applies the configured deployment base.

Heading anchors derive from their text. Repeated headings receive unique suffixes; Unicode heading text is supported. Use the heading's `#` link or table of contents to obtain its current address. Renaming a heading can change incoming links.

### Keep old heading links

When renaming a heading or moving a page to Stato, add `headingAliases` to that page's frontmatter. Copy the new ID from the heading's `#` link and write each pair as `old-id=canonical-id`, without the leading `#`. Separate multiple pairs with commas.

```md
---
title: Deployment guide
headingAliases: deploy-to-production=publish-the-site
---

## Publish the site
```

Both URLs reach the same heading in the static HTML. The table of contents and the heading's share link use the canonical ID. Stato accepts internal links to either ID and reports missing targets, duplicate aliases and collisions with existing page anchors at build time. IDs in these pairs can contain Unicode letters, marks and numbers, underscores, and hyphens. This option requires a release newer than 0.1.2.

Routes that differ only by letter case collide on some static hosts. Stato reports both source files during the build.

Stato checks local documents, anchors and public asset targets, and reports duplicate routes and unsafe local paths. External HTTP(S), mail and telephone links are preserved without network checks. Generated definitions can use [stable reference links](./rpc.md#stable-reference-links).

## Images and downloads

Put static files in `public/` and link to their output paths:

```md
![Architecture overview](/images/architecture.png)
[Download the example](/example.zip)
```

These examples assume corresponding files in `public/images/` and `public/`. Missing local files fail validation. Public assets are copied into the build; they do not become documentation pages.

## Heading fragments

A heading normally gets an ID based on its text. Append `{#stable-id}` to keep that ID after you edit the visible text:

```md
## Configure the client {#client-setup}
```

Use a unique ID containing Unicode letters, marks, digits, underscores or hyphens. To keep several old bookmarks on one heading, use `headingAliases` in frontmatter. The TOC and heading share controls always use the canonical ID.

Use `tocTitleId: toc-title` when the old address pointed to the table of contents rather than an authored heading. It adds one fragment target in the reading layout at desktop and mobile widths. Run [the URL audit](./migrate.md#audit-published-urls) before publishing.

## Drafts

Set `draft: true` while a page is unfinished. Development shows a visible Draft marker and includes it in preview navigation/search. Production omits it from HTML, navigation, search and the sitemap.

A published page cannot link to an unpublished draft. An explicit navigation selection cannot publish a draft. At least one Markdown page or generated reference must be published for a production build to succeed.

## Rename or remove content

A title edit changes the page title and automatic navigation label. A filename or directory rename changes its route. When renaming `content/install.md` to `content/setup.md`:

1. Update links such as `[Install](./install.md)` to the new source path.
2. If you configured navigation explicitly, replace `/install/` with `/setup/` there too. Automatic navigation updates from the files.
3. Keep heading fragments current if section names also change.
4. Save the affected files and wait for the dev error overlay to clear. A temporary error between saves is expected; no restart is needed.

Removing a page, image or download also requires removing or replacing links to it. Once the remaining content is valid, removed page addresses return 404. Stato does not create redirects automatically. A successful new build removes obsolete pages from `dist/`; preview serves that existing build, so rebuild before expecting it to reflect edits.

Development can include unfinished drafts. Before publishing, run `npm run build`: a guide or explicit navigation item pointing at a draft cannot be published merely because it worked in dev. Fix the source named in the error or publish the intended target with `draft: false`.

## Keep existing bookmarks working

Add former addresses to `aliases` when you move a published page. Use its current route or the stable name of a generated reference as the destination:

```ts
export default {
  site: { title: "Book catalog" },
  aliases: {
    "/install/": "/setup/",
    "/api/v1/catalog/": "@ref/http-api:CatalogApi",
  },
}
```

A bookmark ending in `/api/v1/catalog/#post-readers` still opens the operation. With JavaScript enabled, the browser replaces the old address with the current one and keeps the query string and fragment. With JavaScript disabled, the old address serves the complete current page. Section names must still exist. Internal links, navigation, search and sitemap entries use the current route.

Stato also serves a reference’s OpenAPI or OpenRPC download at its former path. This preserves existing URLs to the **current contract**. Use versioned sites when readers need an older contract. These aliases are static files and work under the configured `base`; a host-level permanent HTTP redirect can be configured separately. Version 0.1.0 does not support this setting.

## Richer content

Ordinary headings, lists, emphasis, links, blockquotes, tables and code fences are supported. Add [source-backed code, tabs, callouts, cards and steps](./components.md) when they clarify an explanation. Register [project-specific Markdown components](./components.md#project-components) in your site configuration to reuse project data in guides.

Next, [organize navigation and search](./reading.md) or [build and publish](./publishing.md).

## Include an image or download from a mounted guide

A guide in a [local content mount](./configuration.md#mount-guides-from-local-packages) can use `![Diagram](./diagram.svg)` or `[Download](./example.zip)`. Write the path relative to the guide's Markdown file. The build copies only referenced files and gives each mount its own published asset URLs. HTML and **View Markdown** use the same URLs, including on a site served under a base such as `/manual/`.

Keep the files inside the configured mount and use regular files. Symbolic links and paths that leave the mount fail with a diagnostic on the referring guide. A missing file also fails. In dev, restore the file or update the link to recover. For downloads, include a file extension. Shared files in the docs app's `public/` directory retain precedence when the existing public URL resolves. Other file types are published as binary downloads.
