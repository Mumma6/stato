# Stato documentation

Stato's public documentation website. The app builds the site with the local framework so it can document and exercise the same workflow a reader uses after installing [`stato-docs`](https://www.npmjs.com/package/stato-docs).

User guides live in [content](content/). The typed [site config](stato.config.ts) selects navigation, reference modules and the optional verification gate. [references.ts](references.ts) combines real core schemas with small illustrative API/RPC definitions. [fixtures](fixtures/) contains those definitions and the greeting module used by references and verified examples.

## Develop and verify

From the repository root:

```sh
pnpm dev
pnpm --filter @stato/docs test
pnpm build
pnpm --filter @stato/docs preview
```

Root dev starts only this site on port 5173 with named terminal logs. Preview serves existing output on port 4173. Builds run the explicitly selected doctest/type-check gate before generating production pages. Reading and navigation must remain usable without JavaScript.

For the optional HttpApi request demonstration only, start `pnpm --filter @stato/docs dev:api` in a separate terminal. It listens on 127.0.0.1:4174, returns deterministic fixture data and is never part of normal dev/build startup.

## Writing documentation

Start with a reader task and a copyable, complete example. Use `stato-docs` and its published subpaths in consumer examples. Keep `@stato/*` imports in this app's workspace code and checkout instructions in [Develop from source](content/guides/try-locally.md). Distinguish behavior available on npm from fixes on `main`, opt-in interactions and future work. Add pages to configured navigation when they belong in the sidebar. Build to catch broken page links, anchors, draft links and stable references.

Keep reusable components in [packages/ui](../../packages/ui/) and CSS in [packages/theme](../../packages/theme/). This app composes the framework rather than maintaining another implementation. Public consumer examples belong in [examples](../../examples/), not inside this app's fixtures.

The site serves its Manrope font locally under the [SIL Open Font License](public/fonts/manrope-OFL.txt).

See [repository setup](../../README.md) and [repository conventions](../../AGENTS.md).
