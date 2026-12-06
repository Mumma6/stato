---
title: Documentation that understands Effect
description: Build a static documentation site for any project with Markdown. If you use Effect, generate reference pages from the Schemas, HTTP APIs and RPC groups your code already defines.
layout: landing
order: 0
---

[Create a Markdown site](./guides/getting-started.md)

:::Callout{title="RegisterReader · POST /readers"}

```ts
name: Schema.String.check(
  Schema.isMinCodePoints(3)
)
```

**Can I register `Al`?**

Raise the minimum name length from two to three. The field table updates, the OpenAPI download shows the new rule, and the build flags the guide’s checked request for `Al`. [Try the change in the library example](./guides/change-an-api-contract.md).
:::

## Document a request from its Schema {#keep-references-tied-to-your-code}

Explain how to register a reader in Markdown. Embed the request Schema where someone needs to fill in the fields. When the contract changes, rebuild to refresh the embedded fields and the standalone reference together.

Follow a [request from an HTTP operation to its Schema](@ref/http-api:UsersApi#post-users), or [connect an existing Effect application](./guides/document-an-effect-api.md).

## Publish a Markdown site {#write-preview-publish}

Start with a title and a Markdown file. Stato gives each page a URL and includes it in navigation and local search. No Effect code is required in your application.

Run `npm run dev` in the starter to see edits as you write. Run `npm run build` to check local links and generate the HTML, CSS and assets in `dist/`. [Publish those files on your static host](./guides/publishing.md).
