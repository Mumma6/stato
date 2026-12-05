import { installationFor, type ProjectPackages } from "./ProjectPackages.js"

export const projectFiles = (packages: ProjectPackages) => {
  const installation = installationFor(packages)

  return [
    ...installation.files,
    {
      name: "package.json",
      content: `${JSON.stringify(
        {
          name: "stato-documentation",
          private: true,
          type: "module",
          packageManager: "pnpm@10.18.0",
          engines: { node: "^24.15.0 || >=26.0.0" },
          scripts: {
            dev: "stato dev",
            build: "stato build",
            preview: "stato preview",
            typecheck: "tsc --noEmit",
          },
          devDependencies: installation.devDependencies,
          ...("pnpm" in installation ? { pnpm: installation.pnpm } : {}),
        },
        null,
        2,
      )}\n`,
    },
    {
      name: "README.md",
      content: `# My documentation

This is a local Stato documentation project. Write Markdown; no Effect code or external account is required.

## Start locally

Use Node.js 24.15 or a later supported release and pnpm 10.18.0. In this directory:

\`\`\`sh
pnpm install
pnpm dev
\`\`\`

Open the printed localhost URL. Edit [content/index.md](content/index.md), save and watch the page reload. Stop the server with Ctrl+C. If its port is busy, use \`pnpm dev --port 5180\`.

## Write your next page

- Create a Markdown file in \`content/\` with a required title in frontmatter. See [the writing guide](content/guide.md).
- \`content/new-page.md\` becomes \`/new-page/\`; a directory's \`index.md\` becomes its directory route.
- Link to other Markdown files using relative paths, such as \`[Next page](./new-page.md)\`. Stato validates page links and anchors.
- Add images and downloads to \`public/\` and reference them from the site root.
- Change the site title in [stato.config.ts](stato.config.ts). Automatic navigation is already enabled.

## Check and build

In another terminal, or after stopping development:

\`\`\`sh
pnpm typecheck
pnpm build
pnpm preview
\`\`\`

Typecheck checks your configuration. Build validates content and links and writes the static website to \`dist/\`. Preview serves that existing output; rebuild after editing content. The generated HTML/CSS can be served by a compatible static host. These commands do not deploy anything.

## Fix common problems

- **Missing title or invalid frontmatter:** open the file named in the error and correct its frontmatter. Development retains the last valid page while reporting the error, then recovers after a valid save.
- **Broken page or heading link:** correct the named target. Published pages cannot link to production-excluded drafts.
- **Draft preview:** \`draft: true\` shows a page in development and excludes it from production. Remove the flag when ready.
- **Preview has no output:** run \`pnpm build\` before \`pnpm preview\`. Preview does not rebuild content.
- **A port is occupied:** stop the other server or choose an explicit \`--port\` for dev/preview.
- **Framework package is missing:** ${installation.recovery}

## Optional Effect references

${installation.referenceSetup}

## Local preview status

${installation.status}

Choose a new directory inside an existing parent directory when initializing. Initialization did not create missing parents, install dependencies, initialize Git or overwrite another directory. Your content and configuration stay in this project.
`,
    },
    {
      name: "stato.config.ts",
      content: `import type { StatoConfig } from "@stato/core"

export default {
  site: { title: "My documentation" },
} satisfies StatoConfig
`,
    },
    {
      name: "content/index.md",
      content: `---
title: Welcome
description: Your documentation starts here.
order: 0
---

## Make it yours

Edit this page in \`content/index.md\`. Stato reloads the page when you save.

Read the [writing guide](./guide.md) to add your next page.
`,
    },
    {
      name: "content/guide.md",
      content: `---
title: Writing pages
order: 1
---

## Add a page

Create a Markdown file in \`content/\` with a title in frontmatter.
Navigation and the table of contents come from your pages.

\`\`\`markdown
---
title: My next page
description: Explain one useful idea.
order: 2
---

## Start here

Write your explanation.
\`\`\`

A file named \`content/next.md\` becomes \`/next/\`. Link to it with a relative Markdown path.
Use \`draft: true\` in frontmatter while a page is unfinished; drafts appear in development and are excluded from production.

## Check your work

Run \`pnpm typecheck\` for configuration, then \`pnpm build\` for content and link validation.
Use \`pnpm preview\` to inspect the built output. The project README explains the local workflow and common errors.

Return to the [home page](./index.md).
`,
    },
    { name: "public/.gitkeep", content: "" },
    { name: ".gitignore", content: "node_modules/\ndist/\n" },
    {
      name: "tsconfig.json",
      content: `${JSON.stringify(
        {
          compilerOptions: {
            target: "ES2024",
            lib: ["ES2024"],
            module: "NodeNext",
            moduleResolution: "NodeNext",
            strict: true,
            exactOptionalPropertyTypes: true,
            noUncheckedIndexedAccess: true,
            verbatimModuleSyntax: true,
            skipLibCheck: true,
            noEmit: true,
            types: [],
          },
          include: ["stato.config.ts"],
        },
        null,
        2,
      )}\n`,
    },
  ]
}
