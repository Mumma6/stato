---
title: Migrate an existing docs site
description: Move Markdown, navigation and public bookmarks to a static Stato site.
---

## Inventory the old site

Save the published route and anchor inventory before changing generators. For a foreign generator, write a JSON object keyed by public route with the IDs captured from each page, such as `{"/docs/setup/":["install","toc-title"]}`. Keep redirects and assets in the same migration plan.

Create a [Stato starter](./getting-started.md) in a new directory and install its dependencies. Run the commands below from that directory. Save the original bookmarks as `previous-bookmarks.json`. For a Fumadocs site, replace `../old-content` and `../old-public` with the paths to its Markdown or MDX and static assets. For Starlight, use the project-root command below. For other generators, inventory their pages manually and continue with the URL audit.

```sh
npm exec -- stato inspect-migration ../old-content --public ../old-public --json
```

The command reports proposed paths and navigation data. It works without evaluating MDX. Ordinary prose and fences can move into Markdown unchanged. Review the file and line diagnostics for imported components, expressions, directives and diagram fences. Convert each supported Fumadocs `meta.json` into the proposed `nav.json`, then replace entries for generated pages with stable `@ref/` selectors. Enable `navigation.directoryMetadata: "nav.json"`. Start with `unlisted: "error"` if you want to review every omitted page. See [navigation options](./reading.md#choose-groups-and-reading-order).

For example, an old `content/docs/sdk/meta.json` might contain:

```json
{
  "title": "SDK reference",
  "defaultOpen": true,
  "pages": ["index", "---Run markers---", "workflow", "step"]
}
```

Save the proposed metadata as `content/docs/sdk/nav.json`. Add the selected generated contract where you want it to appear:

```json
{
  "title": "SDK reference",
  "index": "index",
  "collapsed": false,
  "items": [
    { "section": "Run markers", "items": ["workflow", "step", "@ref/schema:WorkflowFailure"] }
  ]
}
```

Use a `{ "directory": "sdk" }` item in the parent directory's metadata to place this entire subtree.

Copy the pages into the new site’s `content/` directory, preserving the folder structure needed for the old URLs. Give each Markdown page a frontmatter `title`. Copy public files into `public/` and link to them from the site root, for example `/images/workflow.svg`. An authored `./local-development` is relative to the current **public route**. A link written as `./local-development.md` is relative to the **Markdown source file**. Run `npx stato check --json` for computed locations and suggested replacements. [Writing and links](./writing.md)

## Inventory a Starlight project

Run this from your new Stato starter. Replace `../starlight-project` with the
directory containing `astro.config.mjs` and `src/content/docs`.

```sh
npm exec -- stato inspect-migration ../starlight-project --from starlight --json
```

The report lists proposed Markdown destinations and Stato routes, candidate
heading IDs, public assets and files kept under the content and source-asset
directories. Markdown and MDX pages can carry flat title, description and draft
fields. Review YAML nesting, custom slugs, sidebar frontmatter and other
generator-specific fields at the reported lines. Imported components, Astro
pages and expressions need manual review. Starlight's `public/` is the default
asset directory. Pass `--public` to select a different directory.

The CLI reads direct, literal sidebar groups, links and autogenerate entries.
It inventories literal locale settings and a local constant containing them.
It does not run Astro configuration, plugins or loaders. Confirm any computed
settings and review each proposed route against the old published address.
Locale directories stay in the proposed paths. The report does not configure
translations, generate fallbacks or predict custom route and heading behavior.
Use the URL audit below to preserve the published routes and fragments.

## Choose replacements for MDX

| Existing feature                                           | Supported replacement                                                                                                                      |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Markdown prose, lists, GFM tables and standard fenced code | Keep the Markdown. Set the fence language for syntax highlighting.                                                                         |
| Code imported from a file                                  | Use a [source-backed fence](./components.md#show-a-source-file) with `source="path/to/file.ts"`.                                           |
| JSX callouts, cards, steps and tabs                        | Use the [built-in Markdown components](./components.md). All tab panels can be read with JavaScript disabled.                              |
| Custom JSX and inline JavaScript                           | Rewrite as Markdown or use the [project component templates](./customization.md). An interactive explorer uses an explicit browser module. |
| Mermaid                                                    | Keep a single fence and configure a [build-time renderer](./diagrams.md), or link an accessible static image.                              |
| Theme overrides                                            | Add project CSS in `styles` and override [theme tokens](./customization.md).                                                               |

## Audit published URLs

Set route `aliases` for addresses that moved, and use [heading pins, heading aliases, or a TOC fragment](./writing.md#heading-fragments) for old section addresses. Build, then check the new inventory:

```sh
npx stato build
npx stato check-urls previous-bookmarks.json --json
npx stato preview
```

The build writes `dist/stato-urls.json`. Use a previous copy or the route-to-fragments mapping above. The audit checks fragments whether the old route includes a trailing slash or omits it. Check the host separately to verify that both URL forms reach the published page. Missing addresses fail the audit. A unique source, reference identity or heading label can suggest a replacement. Review ambiguous matches yourself. To accept a missing address, give its full old URL and a reason in a JSON file and pass `--exceptions exceptions.json`. The report still lists accepted exceptions.

An alias serves a static copy at the old path. Both paths remain usable without JavaScript. An HTTP redirect is an optional host rule. It controls status codes and can preserve the original fragment when the redirect destination has no fragment of its own.

## Publish from a workspace

For an origin site whose authored routes start at `/docs/`, use `base: "/"` and place that content under `content/docs/`. Keep any aliases and redirect paths in that public namespace. For a documentation site mounted at `/docs/`, keep sources directly under `content/`, use `base: "/docs/"`, and mount the contents of `dist/` under that prefix on the host. A deployment base does not add a directory inside the build output.

On Vercel, point the project root at the docs workspace, set the build command to build any contract workspaces first, and publish its `dist` directory. Configure directory indexing, trailing slashes, entry redirects and Markdown MIME types as described in the [static hosting guide](./publishing.md). Check a non-root document, a missing document, a missing asset, and both versions of a preserved fragment against the deployed URL. Confirm each 404 is an actual HTTP status.

See [use an existing workspace Schema](./workspace-schema.md) to add a generated reference to the same tree.
