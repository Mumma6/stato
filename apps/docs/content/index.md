---
title: Docs for Effect projects
description: Write guides in Markdown. Stato builds reference pages from the Effect definitions your app already uses and publishes both in one static site.
layout: landing
order: 0
---

[Get started](./guides/getting-started.md)

:::Callout{title="content/guide.md"}

```md
---
title: Project guide
---

## Install

Run `npm install -D stato-docs` to add the `stato` command.
```

**Project guide**

### Install

Run `npm install -D stato-docs` to add the `stato` command.
:::

## Write, preview, publish

1. **Write a page.** Add a Markdown file in `content/`. The filename becomes its URL.
2. **Preview locally.** Run the dev command and edit the file. The browser reloads when you save.
3. **Build your site.** Stato checks links and writes HTML, CSS and assets to `dist/`. Serve those files with your static host.

## Keep references tied to your code

Select the Schemas, HttpApi contracts or RPC groups you want to document. Stato picks up changes to those definitions on the next build. Readers can follow links from your guides to the generated references and browse both in the same site.

See [how to add your first reference](./guides/effect-references.md) or read a [generated API reference](@ref/http-api:UsersApi#post-users).
