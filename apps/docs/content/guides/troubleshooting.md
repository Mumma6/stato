---
title: Troubleshooting
description: Turn common setup, content and build failures into a concrete next step.
order: 11
---

## Start with the source in the message

Build errors name a configuration file, Markdown source, selected definition or code-source path. Fix that input and build again. Development keeps the last successful page with an error overlay, then recovers after a corrected save.

Run `npm run build` to validate configuration, pages and links. If you have enabled [TypeScript checking](./configuration.md#check-configuration-with-typescript), run `npm run typecheck` as well.

## Setup and commands

| Symptom                                                        | Next action                                                                                                                           |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| The terminal cannot find `stato`                               | Run `npm install` in the project, then use `npm run dev` or `npm exec -- stato --help`.                                               |
| A dev/preview port is occupied                                 | Stop the other server or pass an explicit `--port`. Dev defaults to 5173; preview to 4173.                                            |
| A Vite flag is unrecognized, or `vite.config.ts` seems ignored | CLI commands supply their own Vite config. Use supported flags or choose [direct Vite integration](./cli.md#direct-vite-integration). |
| Preview is missing output or shows an old version              | Run `npm run build` first, then restart preview. Markdown edits alone do not update a built site.                                     |

## Markdown, navigation and links

If the search page opens but typing does not filter results, run `npm ls stato-docs` from your project. Sites built with `0.1.0` provide the page directory without interactive filtering. Install `stato-docs@0.1.1` or later and rebuild the site to enable interactive filtering.

| Symptom                                          | Next action                                                                                                                                                                     |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Missing/invalid frontmatter                      | Add a nonempty `title`; use only supported flat fields and explicit Boolean/number values.                                                                                      |
| Unknown configuration field                      | Check spelling in `stato.config.ts`, including nested keys. See the [complete option table](./configuration.md#available-options).                                              |
| Two files claim the same route                   | Keep either `guide.md` or `guide/index.md`, or rename one. Both map to `/guide/`.                                                                                               |
| A local page, asset or anchor cannot be resolved | Check the source path/route, case and current heading ID. Put downloads/images in `public/`.                                                                                    |
| A published page links to a draft                | Publish the target, remove the link, or make the referring page a draft. Production cannot expose unpublished targets.                                                          |
| No published documentation pages remain          | Set `draft: false` on at least one page/reference. Use dev to preview an all-draft project.                                                                                     |
| A navigation selection is missing or repeated    | Select existing published pages once, by canonical route or stable reference. Check nested sections and directory metadata for a duplicate selection.                           |
| `/search/` is reserved                           | Rename that content page or set `search: false` before supplying your own.                                                                                                      |
| A code-source fence fails                        | Leave the fence body empty. Check the project-relative `source` path and the 256 KiB file limit. For a [named region](./components.md#show-a-named-region), check both markers. |
| A public asset collides with output              | Rename it. Public HTML and `stato.css` cannot replace generated files; API JSON and configured sitemap paths are also reserved.                                                 |

## Effect references and interactions

| Symptom                                            | Next action                                                                                                                                                |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A stable reference cannot be found                 | Match the explicit selection name and kind, such as `schema:User`; display titles and annotation identifiers are different.                                |
| Schema identifiers are ambiguous                   | Give different logical definitions distinct identifiers. Reuse the same actual definition across selections.                                               |
| A reference import starts application code         | Move contracts into a definition-only module and keep bootstraps, production Layers and credentials elsewhere.                                             |
| A Schema explorer has no matching definition       | Register the same selected identity in the explicit browser module and configure `schemaExplorer`.                                                         |
| An explorer is unavailable without scripts         | Static reading remains available. Reader interaction needs JavaScript and `enhanceContent: true`.                                                          |
| An HttpApi demo cannot reach its target            | Check the configured target, browser CORS/mixed-content rules and whether the test API is running. Documentation dev does not start an API.                |
| Optional TypeScript/example tooling is unavailable | Follow the [local integration setup](./effect-references.md) and [verification guide](./verified-examples.md); preserve the compatible tool/compiler pins. |

## Missing pages after hosting

Set `base` to the URL path where the contents of `dist/` are served. Avoid repeating that prefix in Markdown links. Configure your static host's directory-index behavior and use `404.html` for missing routes with status 404.

A successful local build does not configure a hosting provider. Check the [publishing guide](./publishing.md) and the host's own routing settings.

## Cloudflare returns 403 to a documentation reader

If a Markdown URL opens in your browser but a command-line client receives HTTP 403 with error 1010 on `workers.dev`, Cloudflare's Browser Integrity Check rejected the request before it reached the Worker. Try opening the same URL with curl.

If you need to support clients whose request headers you cannot configure, serve the Worker on a custom domain in a zone you control. Cloudflare documents the hostname restrictions and configuration options in its [workers.dev routing guide](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/#browser-integrity-check-on-workersdev).

## Recover after renaming or deleting content

The error identifies the referring page or configured navigation field, which may be different from the file you just moved. Update authored `.md` links, heading fragments and explicit navigation routes together. For deleted public assets, restore the file or replace/remove its image/download links.

Dev retains the last valid document while showing the error. Seeing its old text does not mean the save was ignored. Once all affected sources are valid, the overlay clears and removed routes return 404. No server restart is needed. Production requires another successful `npm run build`; `npm run preview` never recompiles edits.

## Enable static Effect references

Check the compatible Effect version, set `references` in your configuration and confirm that TypeScript includes the definition files. Follow [reference setup](./effect-references.md#install-reference-support). [TypeScript extraction](./typescript-references.md) and [example verification](./verified-examples.md) have separate tool requirements.

## Migration checks

- An extensionless `./local-development` on `/guide/start/` resolves to `/guide/start/local-development/`. If the files are Markdown siblings, use `./local-development.md`. Run `npx stato check --json` to see the computed route and any suggested edit.
- If preview shows yesterday's page, run `npx stato build` first. Use `npx stato dev` for live authoring and watcher diagnostics.
- If a workspace import points at missing `dist`, run the application package's build before the docs check. Confirm its package exports point at the built JavaScript and declarations. Use the [compatibility matrix](./compatibility.md) when the definition loads but inspection fails.
- If a missing hosted page returns 200, remove the catch-all rule that serves your homepage. Request a missing document and asset after configuring the [static host](./publishing.md#missing-pages).
