# Stato documentation

The real documentation website, built entirely through Stato's consumer packages.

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

Start with a reader task and a copyable, complete example. Write installation examples using the intended public npm names. Keep checkout and archive workflows in the local preview guide. Distinguish built-in behavior, opt-in interactions and future work. Link to the next useful guide. Add a new page to configured navigation when it should appear in the sidebar. Build to catch local page, anchor, draft and stable-reference failures.

Keep reusable components in [packages/ui](../../packages/ui/) and CSS in [packages/theme](../../packages/theme/). This app composes the framework rather than maintaining another implementation. Public consumer examples belong in [examples](../../examples/), not inside this app's fixtures.

The site serves its Manrope font locally under the [SIL Open Font License](public/fonts/manrope-OFL.txt).

See [repository setup](../../README.md) and [repository conventions](../../AGENTS.md).
