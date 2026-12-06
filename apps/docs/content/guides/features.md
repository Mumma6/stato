---
title: What Stato supports
description: Explore Markdown authoring, Effect references and static publishing.
order: 0
---

## Start with Markdown

You can publish guides for a project in any language. The docs build runs on Node.js. The application you document can use any runtime.

| Capability            | What you get                                                                                            | Guide                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Markdown pages        | Validated title/description, file routes, headings, lists, tables, links and code.                      | [Writing pages](./writing.md)                            |
| Connected reading     | Automatic or configured sidebar groups, tables of contents, breadcrumbs, previous/next and Linked from. | [Navigation](./reading.md)                               |
| Local search          | Find a page, field or operation. Without JavaScript, browse the page directory.                         | [Navigation and search](./reading.md#local-search)       |
| Rich content          | Syntax highlighting, optional copy controls, tabs, callouts, cards and steps.                           | [Components](./components.md)                            |
| Source-backed code    | Show a real local file without copying or executing its contents.                                       | [Source files](./components.md#show-a-source-file)       |
| A default theme       | Responsive layout, system appearance, optional theme picker and CSS tokens.                             | [Customization](./customization.md)                      |
| Validation and drafts | Checked routes, page/asset/anchor links, draft publication and actionable failures.                     | [Writing pages](./writing.md)                            |
| Local development     | Content/config/source reload, error recovery.                                                           | [Getting started](./getting-started.md), [CLI](./cli.md) |
| Static delivery       | Portable HTML/CSS, public assets, `404.html` and optional canonical URLs/sitemap.                       | [Publishing](./publishing.md)                            |

## References that understand Effect

Select definitions you already maintain, instead of duplicating their fields in Markdown. All reference types join the same document index and reading experience.

| Integration                                                  | Reference and authoring features                                                                             | Optional reader tools                                                |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| [Effect Schema](./schema-references.md)                      | Structural reference pages, annotations, required fields, named links, encoded/type views and static embeds. | Reader-triggered validation using the original browser-safe decoder. |
| [Effect HttpApi](./http-api.md)                              | Contract pages, parameters, bodies, responses/errors, selected-schema links and OpenAPI JSON.                | Explicit typed requests to a configured target.                      |
| [Effect RPC](./rpc.md)                                       | Methods, payloads, results and stream items, declared errors and Schema links.                               | Downloadable OpenRPC contract.                                       |
| [Schema-backed configuration](./configuration-references.md) | Reference the retained Schema passed to Config.schema.                                                       | Configuration values and secrets are never loaded.                   |
| [TypeScript/JSDoc](./typescript-references.md)               | Opt-in source reference extraction through the official docgen parser.                                       |                                                                      |
| [Verified examples](./verified-examples.md)                  | Validate selected JSON files against their Schema, or type-check and run marked TypeScript examples.         |                                                                      |

Reference generation does not start handlers, transports or production Layers. Entry modules must contain definitions only because their top-level code and lazy construction callbacks can execute during inspection. Interactive browser modules are selected separately.

Start with the [Effect integration overview](./effect-references.md) for installation and shared configuration.

## What needs JavaScript

Reading, navigation, tables of contents, section links, related pages, highlighted code and static references need no JavaScript. All tab panels remain readable without it. Light/dark styling follows the system through CSS.

Search filtering, theme selection, code-copy buttons, tab switching and interactive explorers use optional browser scripts. For script-free HTML, set both `search: false` and `enhanceContent: false`. Neither setting requires a replacement service.

## Content and reference limits

Each site reads Markdown from one local content directory. Nest directories and editorial sections in the [navigation tree](./reading.md#choose-groups-and-reading-order). Source-backed code includes whole local files up to 256 KiB. Use the supported [frontmatter fields](./writing.md#frontmatter-fields) and [content components](./components.md) for page metadata and richer content.

Schemas describe both encoded and decoded representations, and JSON Schema conversion can approximate Effect-specific behavior. Read each reference's representation limits. Interactive checks and requests run trusted code selected by the author; they are not an arbitrary-code sandbox.
