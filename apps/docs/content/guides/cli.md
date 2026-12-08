---
title: CLI and Vite
description: Use local commands for development, static builds and preview.
order: 9
---

## Run the CLI

After [installing Stato](./getting-started.md), use the starter's scripts or call the local executable with `npm exec -- stato`.

| Command                             | What it does                                               | Default                        |
| ----------------------------------- | ---------------------------------------------------------- | ------------------------------ |
| `stato init <directory>`            | Create a starter in a new directory.                       | Requires a path                |
| `stato dev`                         | Serve the site and reload after valid edits.               | Port 5173                      |
| `stato build`                       | Check content and generate static files.                   | `dist/`                        |
| `stato preview`                     | Serve the existing build.                                  | Port 4173                      |
| `stato check`                       | Validate published content without writing a build.        | Add `--json` for diagnostics   |
| `stato inspect-migration <content>` | Inventory Fumadocs content or a Starlight project.         | Read-only                      |
| `stato check-urls <baseline>`       | Compare saved URLs and fragments with the new build.       | Reads `dist/stato-urls.json`   |
| `stato check-contracts <baseline>`  | Compare saved contracts and report affected documentation. | JSON report                    |
| `stato compose-editions <output>`   | Combine built editions in a new directory.                 | Requires at least two editions |
| `stato update-editions <output>`    | Add built editions to an existing catalog.                 | Keeps the current default base |
| `stato discover <manifest>`         | Read a site or edition catalog and optionally search it.   | JSON, up to 30 results         |
| `stato --help`                      | Show commands and options.                                 | Command overview               |

Pass `--help` after a command to see its options. For example, `npm exec -- stato dev --help` lists the development flags.

Run `npm exec -- stato init docs` to create a starter in `docs/` from a project that already has `stato-docs` installed. Then install dependencies in the new directory. To create a site without an existing project, follow the [npm quick start](./getting-started.md).

## Check without writing a build

Run `npm exec -- stato check` to validate production configuration, links, assets and [Schema-checked JSON examples](./verified-examples.md#check-a-json-example-against-a-schema) without replacing `dist/`. Both check and build run the marked TypeScript example gate when configured. Use `--json` for CI diagnostics. Use `--root` to select another project. Use dev for automatic reload. Preview serves the last successful build.

`npx stato inspect-migration old-content --public public --json` inventories Fumadocs content and metadata. `npx stato check-urls previous.json --current dist/stato-urls.json --json` checks saved public addresses. See the [migration walkthrough](./migrate.md) for inputs and exit behavior.

See [publishing multiple editions](./publishing.md#compose-independently-built-editions) for composition and updates, or [find documentation for an installed release](./reading.md#find-documentation-for-an-installed-release) to query an existing manual.

## Select a root or port

Commands use the current directory by default. To work on another site or choose a port:

```sh
npm exec -- stato dev --root ../my-documentation --port 5180
npm exec -- stato build --root ../my-documentation
npm exec -- stato preview --root ../my-documentation --port 4180
```

Quote paths containing spaces. Servers bind to localhost. Ports are strict: Stato reports an occupied port instead of silently choosing another. Ctrl+C closes the server and watchers.

These commands load the selected root's `stato.config.ts`. They ignore a separate `vite.config.ts` and do not accept arbitrary Vite flags. Content/configuration failures name their source and exit nonzero when building. Development retains the last valid page and recovers after corrections.

## Direct Vite integration

If your site needs a custom Vite configuration, install Stato and the compatible Vite version:

```sh
npm install -D --save-exact stato-docs vite@8.3.8
```

Create `vite.config.ts`:

```ts
import { stato } from "stato-docs/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [stato()],
})
```

Run Vite directly for that configuration:

```sh
npm exec -- vite
npm exec -- vite build
npm exec -- vite preview
```

`stato({ configFile: "manual.config.ts" })` selects another site config in this direct integration. Keep `stato.config.ts` for normal CLI use. The legacy inline `content` option remains compatible but cannot conflict with `contentDir`.

Continue to [publishing](./publishing.md) or [troubleshooting](./troubleshooting.md).

## Compare saved contract artifacts

Keep two build directories produced with `declarationCatalog` configured for the same package and a known release in each build. From any working directory where the Stato CLI is available, pass the baseline directory, the candidate directory and the package name.

```sh
stato check-contracts ./saved/release --candidate ./saved/candidate --package @example/catalog
```

The version-one JSON report on stdout includes the baseline release, candidate state, structural changes, wire findings with JSON Pointers, and affected guides and examples. Keep `stato-site.json`, `stato-declarations.json` and the generated OpenAPI files together. Without matching OpenAPI files, affected wire findings remain unclassified.

If the candidate could not build, replace `--candidate` with `--failed-check ./check.json`, using the stdout of the candidate's failed `stato check --json` command. The comparison marks candidate coverage incomplete and retains available diagnostics.

By default, findings exit 0 for review. Use `--fail-on breaking` to exit 1 for a potentially breaking wire finding. Use `--fail-on review` to also fail on incomplete coverage, unclassified wire findings or structural changes that require review. A policy rejection includes the report on stdout with `ok: false`. CLI errors go to stderr. Invalid arguments or input exit nonzero without a report.

## Generate a reference for your own Effect CLI

With Effect 4.2.1, select an exported command value in your documentation project's references module. This experimental adapter uses the CommandSpec API from that version. Start with a module that defines a command and exports it independently of the executable launcher.

```ts
import type { References } from "stato-docs/references"
import { command } from "./src/command.js"

export default {
  clis: [
    { name: "Tools", title: "Tools CLI", route: "/reference/tools/", command },
  ],
} satisfies References
```

Set `references: "references.ts"` in `stato.config.ts`, build your site, then open `/reference/tools/`. Link to the reference from a guide with `@ref/cli:Tools`. You can search for visible flags and link to their headings. The declaration catalog includes the same selected command and parameter identities when enabled.

The reference lists visible flags and their scopes, positional arguments and aliases. It omits unlisted branches, hidden options, conflicting spellings and built-in flags. It describes fallback categories without publishing values or running defaults, prompts or command handlers. The selected module's top-level code still runs during the build, so select a definition-only module.
