# Stato documentation

[Stato's public documentation](https://stato-docs.moarte6.workers.dev/) runs on Cloudflare. The app builds the site with the local framework so it can document and exercise the same workflow a reader uses after installing [`stato-docs`](https://www.npmjs.com/package/stato-docs).

User guides live in [content](content/). The typed [site config](stato.config.ts) selects navigation, reference modules and the optional verification gate. [references.ts](references.ts) combines real core schemas with small illustrative API/RPC definitions. [fixtures](fixtures/) contains those definitions and the greeting module used by references and verified examples. Generated references show links to the definition and its selection. Update their [pinned source locations](reference-sources.ts) when moving or changing those definitions.

## Develop and verify

From the repository root:

```sh
pnpm dev
pnpm --filter @stato/docs test
pnpm build
pnpm --filter @stato/docs preview
```

Root dev starts only this site on port 5173 with named terminal logs. Preview serves existing output on port 4173. Builds run the explicitly selected doctest/type-check gate before generating production pages. Reading and navigation must remain usable without JavaScript.

To exercise the HttpApi explorer against the local fixture, build the workspaces and run `STATO_LOCAL_HTTP_API_DEMO=true pnpm --filter @stato/docs dev`. Start `pnpm --filter @stato/docs dev:api` in another terminal and open the **Create a user** operation on the local Users API reference. The fixture listens on 127.0.0.1:4174 and returns deterministic data. The public site serves the static contract and OpenAPI download.

The docs dev and build commands assemble the [downloadable library project](../../examples/effect-http-api/) from its source files. Re-run the command after changing the example to refresh the download.

## Writing documentation

Follow the [editorial standards](../../AGENTS.md#editorial-standards) for public copy and examples. Keep `@stato/*` imports in this app's workspace code and checkout instructions in [Develop from source](content/guides/try-locally.md). Explain behavior available in the published package and show how to configure optional features. Add pages to configured navigation when they belong in the sidebar. Build to catch broken page links, anchors, draft links and stable references.

Keep reusable components in [packages/ui](../../packages/ui/) and CSS in [packages/theme](../../packages/theme/). This app composes the framework rather than maintaining another implementation. Public consumer examples belong in [examples](../../examples/), not inside this app's fixtures.

The site serves its Manrope font locally under the [SIL Open Font License](public/fonts/manrope-OFL.txt).

The [maintainer deployment workspace](../../infrastructure/documentation/) configures Cloudflare hosting for the built output. The docs application continues to build and preview as a portable static site.

See [repository setup](../../README.md) and [repository conventions](../../AGENTS.md).
