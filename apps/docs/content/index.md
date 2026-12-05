---
title: Documentation that understands Effect
description: Write guides in Markdown. Let the Schemas and API contracts your application uses supply the fields, validation rules and wire formats your readers rely on.
layout: landing
order: 0
---

[Create your documentation site](./guides/getting-started.md)

:::Callout{title="RegisterReader · POST /readers"}

```ts
name: Schema.String.check(Schema.isMinCodePoints(3))
```

**Can I register `Al`?**

The API now needs three characters. The guide shows the new minimum, and its old two-character example fails the build. [Try this contract change](./guides/change-an-api-contract.md).
:::

## Write, preview, publish

1. **[Start a Markdown site](./guides/getting-started.md).** Add a Markdown file in `content/`. The filename becomes its URL.
2. **Preview locally.** Run the dev command and edit the file. The browser reloads when you save.
3. **Build your site.** Stato checks links and writes HTML, CSS and assets to `dist/`. Serve those files with your static host.

## Keep references tied to your code

Select the Schemas, HttpApi contracts or RPC groups you want to document. Stato picks up changes to those definitions on the next build. Readers can follow links from your guides to the generated references and browse both in the same site.

See [how to add your first reference](./guides/effect-references.md) or read a [generated API reference](@ref/http-api:UsersApi#post-users).
