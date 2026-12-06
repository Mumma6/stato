---
title: Your first guide
description: Add a Markdown page, follow its link and preview the built handbook.
---

## Write a page

Add a Markdown file inside `content/`. Stato derives the URL from its location. A file named `guide/index.md` becomes `/guide/`.

## Build locally

```sh
pnpm build
pnpm preview
```

Run these commands from the site directory if you use pnpm. In an npm starter, use `npm run build` and `npm run preview`. The build writes HTML, CSS and assets to `dist/`. You can serve that directory with any compatible static host.

[Return to the introduction](../).
