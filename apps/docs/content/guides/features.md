---
title: Features and current limits
description: Choose what you need and see what is implemented today.
order: 0
---

## Start with Markdown

Markdown is the foundation of every Stato site. These features work as soon as you add your first pages, whether or not you choose to generate Effect references.

| Capability            | What you get                                                                              | Guide                                                    |
| --------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Markdown pages        | Validated title/description, file routes, headings, lists, tables, links and code.        | [Writing pages](./writing.md)                            |
| Connected reading     | Automatic or configured sidebar groups, TOCs, breadcrumbs, previous/next and Linked from. | [Navigation](./reading.md)                               |
| Local search          | A directory of guides and references, with ranked filtering on `main`.                    | [Search and npm availability](./reading.md#local-search) |
| Rich content          | Syntax highlighting, optional copy controls, tabs, callouts, cards and steps.             | [Components](./components.md)                            |
| Source-backed code    | Show a real local file without copying or executing its contents.                         | [Source files](./components.md#show-a-source-file)       |
| A default theme       | Responsive layout, system appearance, optional theme picker and CSS tokens.               | [Customization](./customization.md)                      |
| Validation and drafts | Checked routes, page/asset/anchor links, draft publication and actionable failures.       | [Writing pages](./writing.md)                            |
| Local development     | Content/config/source reload, error recovery.                                             | [Getting started](./getting-started.md), [CLI](./cli.md) |
| Static delivery       | Portable HTML/CSS, public assets, `404.html` and optional canonical URLs/sitemap.         | [Publishing](./publishing.md)                            |

## References that understand Effect

Select definitions you already maintain, instead of duplicating their fields in Markdown. All reference types join the same document index and reading experience.

| Integration                                                               | Available today                                                                                              | Optional interaction                                                 |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| [Effect Schema](./schema-references.md)                                   | Structural reference pages, annotations, required fields, named links, encoded/type views and static embeds. | Reader-triggered validation using the original browser-safe decoder. |
| [Effect HttpApi](./http-api.md)                                           | Contract pages, parameters, bodies, responses/errors, selected-schema links and OpenAPI JSON.                | Explicit typed requests to a configured target.                      |
| [Effect RPC](./rpc.md)                                                    | Methods, payloads, results/stream items, declared/middleware errors, Schema links and OpenRPC JSON.          | Interactive RPC calls are not implemented.                           |
| [Schema-backed configuration](./rpc.md#schema-backed-configuration)       | Reference the retained Schema passed to Config.schema.                                                       | Configuration values and secrets are never loaded.                   |
| [TypeScript/JSDoc](./verified-examples.md#generate-typescript-references) | Opt-in source reference extraction through the official docgen parser.                                       | No interactive runner is added.                                      |
| [Verified examples](./verified-examples.md)                               | Type-check and test explicitly selected marked examples; optionally require them before a production build.  | Execution is an explicit build/test choice.                          |

Reference generation does not start handlers, transports or production Layers. Entry modules must contain definitions only because their top-level code and lazy construction callbacks can execute during inspection. Interactive browser modules are selected separately.

Start with the [Effect integration overview](./effect-references.md) for installation and shared configuration.

## What needs JavaScript

Reading, navigation, TOCs, section links, related pages, highlighted code and static references need no JavaScript. All tab panels remain readable without it. Light/dark styling follows the system through CSS.

Search filtering, theme selection, code-copy buttons, tab switching and interactive explorers use optional browser scripts. For script-free HTML, set both `search: false` and `enhanceContent: false`. Neither setting requires a replacement service.

## Current boundaries

The current content engine uses one local Markdown root and directory routes. Navigation has one level of explicit groups, and search targets small in-memory corpora. Source-backed code includes whole local files up to 256 KiB. Frontmatter is a fixed flat vocabulary. Arbitrary HTML, arbitrary component imports/custom directives in Markdown, nested tab groups and content-source plugins are not supported.

Schemas describe both encoded and decoded representations, and JSON Schema conversion can approximate Effect-specific behavior. Read each reference's representation limits. Interactive checks and requests run trusted code selected by the author; they are not an arbitrary-code sandbox.

## Planned, not available

Optional SSR, versioned docs, content collections, custom plugin APIs, a search dialog/fuzzy search, source regions, interactive RPC calls, an Effect playground, component-preview authoring and reliable Layer graphs remain future work.

Machine-readable/AI representations and project-owned cloud infrastructure are also planned. You can serve the generated files with any compatible static host.
