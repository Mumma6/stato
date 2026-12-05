---
title: Your first guide
description: Put an idea into words, then give it a home.
---

## Write a page

Add a Markdown file inside `content/`. Stato derives the URL from its location. A file named `guide/index.md` becomes `/guide/`.

## Build locally

```sh
pnpm --filter @stato/basic build
pnpm --filter @stato/basic preview
```

The output is ordinary HTML and CSS. You can serve it from any compatible static host.

[Return to the introduction](../).
