---
title: Develop from source
description: Run Stato's own documentation or test a local framework change in a standalone site.
---

Use the [npm quick start](./getting-started.md) to create a site. Use this guide when contributing to Stato or testing a framework change from a checkout.

## Open Stato's documentation

With Node.js 24.15 and pnpm 10.18.0, run these commands from the Stato checkout:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the address printed in the terminal. The documentation and examples on this site are built by Stato. To make your first edit, change a Markdown file in `apps/docs/content/` and save.

## Test framework changes in a standalone site

Create a bundle from the checkout. Use a new directory for the bundle and another for the test site.

```sh
pnpm install --frozen-lockfile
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

The optional adapter is available in the bundle created above. Use the reference install command in the generated project's README. The workspace archives use `@stato/core` for `StatoConfig` and `@stato/docgen/references` for `References`. Use those paths when following [Schema references](/guides/schema-references/) with a workspace bundle.
