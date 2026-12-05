# @stato/cli

The local entry point for creating, developing, building and previewing a Stato site.

It uses native `effect/cli`. `ProjectInitializer` owns safe file creation; `SiteRunner` delegates to Vite and scopes server lifetimes. Compilation and rendering stay in their existing packages.

## Commands

| Command                                           | Behavior                                                       |
| ------------------------------------------------- | -------------------------------------------------------------- |
| `stato init <directory> [--packages <bundle>]`    | Create a starter in a new destination with an existing parent. |
| `stato dev [--root <path>] [--port <number>]`     | Validate content and reload changes; default port 5173.        |
| `stato build [--root <path>]`                     | Validate publication and generate static files in `dist/`.     |
| `stato preview [--root <path>] [--port <number>]` | Serve an existing build; default port 4173.                    |
| `stato --help`                                    | Show native command help; each command also accepts `--help`.  |

Install the CLI in your site with `npm install -D stato`, then use `npm exec -- stato --help` or the scripts from [getting started](../../apps/docs/content/guides/getting-started.md). In the Stato checkout, `pnpm stato` runs the built workspace CLI.

## Initialize from a checkout or bundle

Without `--packages`, init writes absolute checkout links for framework development. With a compatible local bundle, it copies archives into `.stato/packages/` and writes relative dependencies, so the project can move independently. Existing destinations, including empty directories, are refused. Init does not install packages, create missing parent directories, start Git or overwrite files.

Servers bind to localhost, fail on occupied ports and close on interruption. The CLI supplies the Vite plugin and ignores a separate `vite.config.ts`. Expected content/index failures use native CLI diagnostics with a nonzero exit status; their original cause remains available programmatically.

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

See [getting started](../../apps/docs/content/guides/getting-started.md), [CLI guide](../../apps/docs/content/guides/cli.md) and [local preview](../../apps/docs/content/guides/try-locally.md).
