---
title: Documentation that understands Effect
description: Write your guides in Markdown. Generate references from the Effect code you already maintain. Publish them together as one documentation site.
layout: landing
order: 0
---

[Get started](./guides/getting-started.md) [Explore the docs](./guides/index.md)

::::Tabs{label="Explore a guide and its response schema"}
:::Tab{title="Guide"}

**Search the directory**

Find a profile by name. Pass a search term to get a list of matches, or leave it out to browse the directory.

```http
GET /users?search=Ada
```

[View the API reference](@ref/http-api:UsersApi#get-users)
:::
:::Tab{title="Response schema"}

::Schema{ref="schema:User"}

[Explore the full schema](@ref/schema:User)
:::
::::

## A place for your guides {#write-preview-publish}

Start with a Markdown file. Stato takes care of navigation, search and a static site you can publish anywhere. Your project can use any stack.

[Write your first guide](./guides/getting-started.md)

## A reference that follows your code {#keep-references-tied-to-your-code}

Explain an idea in your own words. Leave the field names, request formats and responses to Effect. Stato reads your definitions each time you build.

[Connect an Effect project](./guides/document-an-effect-api.md)
