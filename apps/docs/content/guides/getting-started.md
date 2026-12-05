---
title: Getting started
description: Start your Effect project's docs with one Markdown file. Add references from your app once the site is running.
order: 1
---

## Try it today

Stato is in local preview. From the repository checkout, run `pnpm install --frozen-lockfile` and `pnpm dev`, then open the address in your terminal. Edit `apps/docs/content/guides/getting-started.md` and save to see the change in your browser.

To start a separate project today, [make a local starter](./try-locally.md#try-a-site-of-your-own). It already includes the configuration, Markdown and scripts shown below.

## Install from npm at release

The public npm packages are still pending. This is the intended release setup.

Use Node.js 24.15 or later in the 24.x line. In a terminal, create a project and add Stato:

```sh
mkdir my-docs
cd my-docs
npm init -y
npm install -D stato
npm pkg set "type=module" \
  "scripts.dev=stato dev" \
  "scripts.build=stato build" \
  "scripts.preview=stato preview"
mkdir content
```

Add `stato.config.ts` at the project root:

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
npm run dev
```

Open the URL printed in the terminal, usually `http://localhost:5173`. Edit the welcome paragraph and save. The browser reloads with the change.

Create `content/install.md` with a title and an installation section. It appears at `/install/` and in the sidebar automatically. Link to it from the home page with `[Installation](./install.md)`. Stato checks that the target exists. Use `public/` for images, downloads and other static files.

Stop dev with Ctrl+C. To use a different port, run `npm run dev -- --port 5180`.

## Build and preview the result

```sh
npm run build
npm run preview
```

Build validates configuration and content, then writes the site to `dist/`. Open the printed preview URL to check the output that readers will see. Rebuild whenever you want preview to reflect new edits.

Once you have a page, [generate a reference from an existing Effect definition](./effect-references.md) and link to it from your guide. You can also keep writing Markdown, [organize your pages](./writing.md) or [publish the static files](./publishing.md).
