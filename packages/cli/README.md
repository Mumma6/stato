# @stato/cli

The private workspace behind the `stato` command shipped in [`stato-docs`](https://www.npmjs.com/package/stato-docs). It creates, develops, builds and previews sites.

It uses native `effect/cli`. `ProjectInitializer` owns safe file creation; `SiteRunner` delegates to Vite and scopes server lifetimes. Compilation and rendering stay in their existing packages.

## Commands

| Command                                           | Behavior                                                                   |
| ------------------------------------------------- | -------------------------------------------------------------------------- |
| `stato init <directory> [--packages <bundle>]`    | Create a starter in a new destination with an existing parent.             |
| `stato dev [--root <path>] [--port <number>]`     | Validate content and reload changes; default port 5173.                    |
| `stato build [--root <path>]`                     | Validate publication and generate static files in `dist/`.                 |
| `stato preview [--root <path>] [--port <number>]` | Serve an existing build; default port 4173.                                |
| `stato check [--root <path>] [--json]`            | Check published content and selected JSON examples without writing output. |
| `stato check-urls <baseline> [--current <file>]`  | Compare a previous URL and fragment inventory with the new build.          |
| `stato inspect-migration <content> [--json]`      | Inspect Fumadocs or Starlight sources and propose routes and navigation.   |
| `stato check-contracts <baseline>`                | Compare saved declarations, HTTP contracts and affected guides.            |
| `stato compose-editions <output>`                 | Combine independently built editions.                                      |
| `stato update-editions <output>`                  | Add built editions to an existing local catalog.                           |
| `stato discover <manifest>`                       | Read entry points or search a published edition.                           |
| `stato --help`                                    | Show native command help; each command also accepts `--help`.              |

Install the CLI in an existing project with `npm install -D stato-docs`, then run `npm exec -- stato --help`. To create a site from scratch, follow [Getting started](https://stato-docs.moarte6.workers.dev/guides/getting-started/). In the Stato checkout, `pnpm stato` runs the built workspace CLI.

## What init creates

- The npm CLI pins its own `stato-docs` version in the new project's manifest. The registry starter works with npm or pnpm. Its home page shows authors where to make a first edit, and its writing guide includes a complete second page to copy and instructions for sharing the built site.
- The workspace CLI uses absolute checkout links for framework development.
- With `--packages`, init copies compatible local archives to `.stato/packages/` and writes relative dependencies so the project can move independently.

Choose a new destination whose parent exists. Run your package manager in the generated directory to install dependencies. Init leaves Git setup to you.

Servers bind to localhost, fail on occupied ports and close on interruption. The CLI supplies the Vite plugin and ignores a separate `vite.config.ts`. Expected content/index failures use native CLI diagnostics with a nonzero exit status; their original cause remains available programmatically.

Each TypeScript workspace limits its pack to current JavaScript and declarations. The pack hook writes the list from `src/`, so a previously built module that moved between packages stays out of the archive.

The registry archive gets its own [npm README](npm/README.md). When changing onboarding, check its commands against the root README and Getting started, then inspect `package/README.md` in the assembled tarball.

## Prepare a local bundle

From the checkout root, run `pnpm package:local <new-bundle-directory>`. This builds and packs the six Markdown runtime artifacts and writes a validated inventory plus an installable bootstrap with a README. Add `--references` to include an optional seventh docgen archive and its compatible Effect pin. It is copied but never installed by init; generated READMEs give the explicit add command. A recipient runs `pnpm install` inside the bundle, then `pnpm stato init <new-project> --packages .`. Only archive metadata and regular-file presence are checked by init; packages are trusted code. Nothing is installed by init or published by the preparation command. Missing parents and existing destinations are not created/overwritten.

## Work on this package

From the repository root:

```sh
pnpm build
pnpm --filter @stato/cli typecheck
pnpm --filter @stato/cli test
pnpm stato --help
```

Archive tests install the six Markdown runtime packages without repository module links and exercise the built binary, reload and preview. Run `pnpm test:packaging` from the root to verify Markdown, static Effect references, TypeScript extraction and verified examples from installed archives. The fixture installs the actual bundle bootstrap, runs `init --packages`, removes the bootstrap and moves the generated project before installation. It does not rewrite the generated manifest.

Consumer tests generate a project outside the monorepo, install/typecheck/build it and exercise dev reload, preview, clear failures and scoped shutdown. The archive fixture also follows a complete Markdown authoring journey: assets, drafts, navigation, renames/deletion, error recovery and production cleanup.

See the [CLI guide](https://stato-docs.moarte6.workers.dev/guides/cli/) and [source development guide](https://stato-docs.moarte6.workers.dev/guides/try-locally/).

### Verify a release archive

From the repository root, choose a new output directory and pack the candidate. The same file passed to the test is the input to the publish job.

```sh
pnpm package:release /tmp/stato-release 0.1.1-rc.1
pnpm --filter @stato/cli exec playwright-core install chromium
STATO_RELEASE_ARCHIVE=/tmp/stato-release/stato-docs-0.1.1-rc.1.tgz pnpm --filter @stato/cli exec vitest run test/release-archive.test.ts test/release-examples.test.ts
```

Set `STATO_BROWSER_EXECUTABLE` to use an existing compatible Chromium installation. The gate installs the archive in temporary npm and pnpm projects, checks static references and marked examples, then exercises production search, keyboard focus and script-free mobile navigation. The release workflow installs Chromium before running this gate.
