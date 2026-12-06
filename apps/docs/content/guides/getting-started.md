---
title: Getting started
description: Start a documentation site, edit its welcome page and build it for your readers.
order: 1
---

## Create a site

Use Node.js 24.15 or later in the 24.x series, or Node.js 26 or later. Check with `node --version`. [Download Node.js](https://nodejs.org/en/download) if needed.

In a terminal, choose a parent directory for the new `my-docs` folder. These commands create the site, install its dependencies and start a local server. npm comes with Node.js.

::::Tabs{label="Package manager"}
:::Tab{title="npm"}

```sh
npx stato-docs@latest init my-docs
cd my-docs
npm install
npm run dev
```

If npm asks to install `stato-docs`, confirm.
:::
:::Tab{title="pnpm"}

```sh
pnpm dlx stato-docs@latest init my-docs
cd my-docs
pnpm install
pnpm dev
```
:::
::::

To reproduce a starter, replace `@latest` with the release you want, for example `npx stato-docs@0.1.7 init my-docs`. The starter pins the CLI version you ran. The footer on Stato’s official documentation identifies its release or main-branch preview.

Open the local address printed in the terminal. You should see **Welcome**, with **Writing pages** in the navigation. Keep the terminal running while you edit.

## Write your first page

Open the existing `my-docs/content/index.md` in your editor. Change `title: Welcome` to `title: My handbook` and save. **My handbook** should appear as the page heading and in the navigation. The text below the closing `---` is the Markdown your readers see.

## Preview and add a page

Create `content/install.md` inside `my-docs` with this content:

```md
---
title: Installation
---

## Requirements

Install Node.js before running the examples.
```

Save, then select **Installation** in the navigation. Its address ends in `/install/`. Add `[Installation](./install.md)` to the bottom of `content/index.md` to link there from your home page.

## Set your site title

To rename the whole site, open `stato.config.ts` and change `site.title` from `"My documentation"` to your project name. This changes the name in the site header. Each page keeps the title in its own Markdown file.

## Build and preview the result

Stop the development server with Ctrl+C. From `my-docs`, run:

```sh
npm run build
npm run preview
```

With pnpm, use `pnpm build` and `pnpm preview`. Open the printed preview address and follow **Installation**. The build checks page links and writes the files you can [publish on a static host](./publishing.md) to `dist/`.

To extend the site, [write more Markdown pages](./writing.md). If your app uses Effect, [add your first Schema reference](./schema-references.md) or [connect an existing HttpApi](./document-an-effect-api.md).
