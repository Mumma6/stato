---
title: Getting started
description: Start your Effect project's docs with one Markdown file. Add references from your app once the site is running.
order: 1
---

With the published `stato-docs@0.1.0`, production search lists the pages but typing does not filter them. The checkout includes a correction for the next release.

## Create a site

With Node.js 24.15 and pnpm 10.18.0, create a starter in a new directory:

```sh
pnpm dlx stato-docs init my-docs
cd my-docs
pnpm install
```

The starter includes Markdown, a configuration file and commands to preview and build your site. It pins the version of [`stato-docs`](https://www.npmjs.com/package/stato-docs) that created it. Markdown sites need no application-level Effect setup. To add documentation to an existing app, [install the CLI in that project](./document-an-effect-api.md#give-the-docs-their-own-directory).

## Set your site title

Edit `stato.config.ts` at the root of your new site:

```ts
export default {
  site: { title: "My project" },
}
```

## Write your first page

Create `content/index.md`:

```md
---
title: My project
description: A short guide to using my project.
---

## Welcome

Explain what your project does and who it helps.
```

Each page needs a title in frontmatter. Stato uses it as the page heading and sidebar label.

## Preview and add a page

```sh
pnpm dev
```

Open the URL printed in the terminal, usually `http://localhost:5173`. Edit the welcome paragraph and save. The browser reloads with the change.

Create `content/install.md` with a title and an installation section. It appears at `/install/` and in the sidebar automatically. Link to it from the home page with `[Installation](./install.md)`. Stato checks that the target exists. Use `public/` for images, downloads and other static files.

Stop dev with Ctrl+C. To use a different port, run `pnpm dev --port 5180`.

## Build and preview the result

```sh
pnpm build
pnpm preview
```

Build validates configuration and content, then writes the site to `dist/`. Open the printed preview URL to check the output that readers will see. Rebuild whenever you want preview to reflect new edits.

Once you have a page, [generate a reference from an existing Effect definition](./effect-references.md) and link to it from your guide. You can also keep writing Markdown, [organize your pages](./writing.md) or [publish the static files](./publishing.md).
