import { installationFor, ProjectPackages } from "./ProjectPackages.js"

export const projectFiles = (packages: ProjectPackages) => {
  const installation = installationFor(packages)
  const registry = ProjectPackages.$is("Registry")(packages)
  const manager = registry ? "npm" : "pnpm"
  const run = registry ? "npm run" : "pnpm"

  return [
    ...installation.files,
    {
      name: "package.json",
      content: `${JSON.stringify(
        {
          name: "stato-documentation",
          private: true,
          type: "module",
          ...(registry ? {} : { packageManager: "pnpm@10.18.0" }),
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

To update the home page, edit [content/index.md](content/index.md). The text below the second \`---\` line is what your readers see. Use a text editor or your repository's web editor. Published sites show the change after your team's next build and deployment.

## Start locally

Use Node.js 24.15 or later in the 24.x series, or Node.js 26 or later. Open a terminal in this directory and run:

\`\`\`sh
${manager} install
${run} dev
\`\`\`

Open the local address printed in the terminal. On the **Welcome** page, follow the instructions for making your first edit. Keep the terminal running while you write. Stop it with Ctrl+C.${registry ? "\n\nIf you use pnpm, run `pnpm install` and `pnpm dev`. Use `pnpm build` and `pnpm preview` for the steps below." : ""}

## Write your next page

- Create a Markdown file in \`content/\` with a required title in frontmatter. See [the writing guide](content/guide.md).
- \`content/new-page.md\` becomes \`/new-page/\`; a directory's \`index.md\` becomes its directory route.
- Link to other Markdown files using relative paths, such as \`[Next page](./new-page.md)\`. Stato validates page links and anchors.
- Add images and downloads to \`public/\` and reference them from the site root.
- Change the site title in [stato.config.ts](stato.config.ts). Automatic navigation is already enabled.

## Check and build

In another terminal, or after stopping development:

\`\`\`sh
${run} typecheck
${run} build
${run} preview
\`\`\`

Open the preview address and follow a link to the second page. When you are ready to share your site, publish the contents of \`dist/\` on a static host. The [publishing guide](https://stato-docs.moarte6.workers.dev/guides/publishing/) covers the build settings and how to check the published address.

## Fix common problems

- **Missing title or invalid frontmatter:** open the file named in the error and correct its frontmatter. Development retains the last valid page while reporting the error, then recovers after a valid save.
- **Broken page or heading link:** correct the named target. Published pages cannot link to production-excluded drafts.
- **Draft preview:** \`draft: true\` shows a page in development and excludes it from production. Remove the flag when ready.
- **Preview has no output:** run \`${run} build\` before \`${run} preview\`. Preview does not rebuild content.
- **A port is occupied:** stop the other server or choose an explicit \`--port\` for dev/preview.
- **Framework package is missing:** ${installation.recovery}

## Optional Effect references

${installation.referenceSetup}

## Package installation

${installation.status}

Choose a new directory inside an existing parent directory when initializing. Initialization did not create missing parents, install dependencies, initialize Git or overwrite another directory. Your content and configuration stay in this project.
`,
    },
    {
      name: "stato.config.ts",
      content: `import type { StatoConfig } from "${installation.configurationPackage}"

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

Open \`content/index.md\` in your editor. Change \`title: Welcome\` to the name you want for this page and save. You will see the new heading here and in the navigation.

Replace this introduction with a sentence explaining who your project is for and what they can do with it.

[Add your next page](./guide.md) when you are ready.
`,
    },
    {
      name: "content/guide.md",
      content: `---
title: Writing pages
order: 1
---

## Add a page

Create \`content/next.md\` and paste in the example below. Replace the sample text with something your readers can try.

\`\`\`markdown
---
title: My next page
description: Explain one useful idea.
order: 2
---

## Start here

Write your explanation.
\`\`\`

Save and select **My next page** in the navigation. Its address ends in \`/next/\`. To link to it from your home page, add \`[My next page](./next.md)\` to \`content/index.md\`.

## Share your site

Stop the local server with Ctrl+C. From your project directory, run \`${run} build\` and then \`${run} preview\`. Open the printed address to check what readers will see. To put the site online, publish the files in \`dist/\` using the [publishing guide](https://stato-docs.moarte6.workers.dev/guides/publishing/).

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
