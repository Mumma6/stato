---
title: Try the local preview
description: See Stato in action or try an independent site with a local package bundle.
---

## Open Stato's documentation

With Node.js 24.15 and pnpm 10.18.0, run these commands from the Stato checkout:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the address printed in the terminal. The documentation and examples on this site are built by Stato. To make your first edit, change a Markdown file in `apps/docs/content/` and save.

## Try a site of your own

Create a bundle from the checkout. Use a new directory for the bundle and another for the new site.

```sh
pnpm package:local ../stato-packages --references
cd ../stato-packages
pnpm install
pnpm stato init ../my-docs --packages .
cd ../my-docs
pnpm install
pnpm dev --port 5180
```

Edit `content/index.md`. The project has its own copy of the framework archives under `.stato/packages/`. Keep that directory with the source if you move the project. Build and preview it with `pnpm build` and `pnpm preview`.

## Add Effect references

The optional adapter is available in the bundle created above. From the new project, use the reference install command in its README. Then follow [Schema references](/guides/schema-references/) for your first reference or [Document an Effect API](/guides/document-an-effect-api/) for a complete contract example. In the API walkthrough, skip its npm install step and use the archive-installed CLI and adapter.
