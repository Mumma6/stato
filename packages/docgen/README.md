# @stato/docgen

The private workspace that turns existing definitions into Stato's shared content model. Its adapters ship in the `stato-docs` distribution.

Schema, HttpApi, RPC and TypeScript references participate in the same publication, routes, navigation, links and search as authored Markdown. This package supplies validated reading data; UI and Vite own rendering and delivery.

In a Stato site that uses the matching Effect version:

```sh
npm install -D stato-docs effect@4.2.0
```

Use `import type { References } from "stato-docs/references"` in a definition-only `references.ts` module, then select that module in `stato.config.ts`. See the [Effect integration guide](https://stato-docs.moarte6.workers.dev/guides/effect-references/).

## Workspace entry points

| Export                     | Responsibility                                                      |
| -------------------------- | ------------------------------------------------------------------- |
| `@stato/docgen`            | Effect Schema selections and structural reference generation.       |
| `@stato/docgen/references` | The shared `References` selection for `schemas`, `apis` and `rpcs`. |
| `@stato/docgen/http-api`   | HttpApi selections and official OpenAPI conversion.                 |
| `@stato/docgen/rpc`        | RPC selections and official OpenRPC conversion.                     |
| `@stato/docgen/typescript` | Optional TypeScript/JSDoc reference extraction.                     |
| `@stato/docgen/examples`   | Optional checking of explicitly marked code examples.               |

## Official tooling and limits

Schema, HttpApi and RPC adapters use official Effect representation/conversion APIs. They do not start handlers, build production Layers or run decoders. Trusted definition imports and lazy construction callbacks can execute, so keep application startup elsewhere.

Only the optional TypeScript adapter loads the official `@effect/docgen` parser. Marked-example verification uses official `@effect/doctest` plus separate TypeScript checking; runtime execution is an explicit opt-in handled by the build integration. Ordinary Markdown and Schema references do not require these optional tools.

Static Schema/HttpApi/RPC consumers are verified with TypeScript 7.0.2 and do not install the official docgen/doctest packages. The optional compiler peer accepts that exact tested version as well as the earlier tool range. The upstream parser retains its own narrower compiler compatibility; this does not broaden its supported versions.

The compatible tool pins are 4.2.0. The optional parser/checker boundary currently uses TypeScript 5.9.3, while the rest of the workspace uses 7.0.2. Optional peer requirements are declared in [package.json](package.json). Do not float these independently.

Core, search and docgen stay independent of Effect UI, the DOM, Vite and the theme. Each reference starts from an explicit source selection.

The bundled adapter also reads selected local OpenAPI 3.1.0 JSON files and visible command trees from Effect 4.2.0. See the [OpenAPI import guide](https://stato-docs.moarte6.workers.dev/guides/http-api/#publish-a-local-openapi-contract) and the [experimental CLI reference guide](https://stato-docs.moarte6.workers.dev/guides/cli/#generate-a-reference-for-your-own-effect-cli) for their input limits.

## Work on this package

From the repository root:

```sh
pnpm build
pnpm --filter @stato/docgen typecheck
pnpm --filter @stato/docgen test
```

Follow the [Schema](https://stato-docs.moarte6.workers.dev/guides/schema-references/), [HttpApi](https://stato-docs.moarte6.workers.dev/guides/http-api/), [RPC](https://stato-docs.moarte6.workers.dev/guides/rpc/), [TypeScript](../../apps/docs/content/guides/typescript-references.md) and [verified-example](https://stato-docs.moarte6.workers.dev/guides/verified-examples/) guides for consumer configuration.
