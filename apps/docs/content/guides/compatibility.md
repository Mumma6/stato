---
title: Toolchain compatibility
description: Choose Node, TypeScript and Effect versions for the Stato integrations you use.
---

Install a specific Stato version for repeatable builds. The [release workflow](https://github.com/Mumma6/stato/actions/workflows/publish-npm.yml) tests the same packed archive on Node 24.15 and Node 26. The package declares Node `^24.15.0 || >=26.0.0`. These pins were verified with `stato-docs@0.1.8`. Run `npm ls stato-docs effect typescript` in your docs project before choosing the row for your integration.

| Workflow                             | Versions and boundaries                                                                                                                                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Markdown only                        | The package supplies Effect internally. A handwritten configuration needs no optional libraries. The typed starter uses TypeScript 7.0.2.                                                                    |
| Static Schema and static embeds      | The original app package may use Effect 4.1.0 with Stato's Effect 4.2.1. The archive test imports compiled workspace exports and type-checks `satisfies References`.                                         |
| HttpApi and RPC, OpenAPI and OpenRPC | Use Effect 4.2.1 declarations with this toolchain. Static generation inspects selected modules and emits downloads.                                                                                          |
| Schema and HttpApi explorers         | Pin Effect 4.2.1 in the docs and the browser-visible contracts. Register browser-safe modules explicitly. Cross-version static Schema compatibility does not extend to explorers.                            |
| TypeScript extraction                | The optional adapter uses `@effect/docgen@4.2.1` and the TypeScript 5.9.3 compiler API.                                                                                                                      |
| Marked examples                      | Type checks use the TypeScript 5.9.3 compiler API with `@effect/doctest@4.2.1`. Runtime checks use the doctest Vitest plugin and Vitest 5.1.1. TypeScript 7.0.2 remains the ordinary typed-starter compiler. |

For HttpApi, RPC and browser explorers, install the docs dependency with `npm install --save-exact effect@4.2.1`. A caret range can select a newer Effect patch on the next install. If TypeScript reports incompatible declarations from two copies of Effect, run `npm ls effect` in the docs project and align its contract dependencies with the tested version.

Use [the workspace Schema walkthrough](./workspace-schema.md) for a built application package. An import error naming a missing `dist` file is resolved by building the dependency. If the definition itself cannot be inspected, try the known compatible Effect pin for that integration in the fixture, and check that all original modules come from definition-only exports.

For a machine-readable version label, open `/stato-site.json` on the official documentation site. Its top-level `version` identifies the manifest format. The npm version is in `release.version` for a release build.

## Build an independently versioned manual

Add an `edition` to `stato.config.ts` when you need to archive a manual at a permanent deployment path. Keep the toolchain for that release pinned in the documentation project. Set `base` to where the finished files will be served.

```ts
import type { StatoConfig } from "stato-docs"

export default {
  site: { title: "Example SDK" },
  base: "/manual/v1/",
  edition: {
    package: "@example/sdk",
    release: "1.0.0",
    locale: "en",
    lifecycle: "supported",
  },
} satisfies StatoConfig
```

Run `stato build` from the documentation project. Keep the complete output directory, including `stato-edition.json`. Serve that directory at `/manual/v1/`. The edition's `release` identifies the package described by the manual. The descriptor's `producer` identifies the Stato build tool, and its `version` identifies the descriptor format. Give each edition its actual locale and one lifecycle label: `current`, `supported`, `archived` or `preview`. The label describes this build and does not change the page language or select a default across editions.

The descriptor lists every output file by relative path, byte count and SHA-256, excluding the descriptor itself. Its indexes point to the URL inventory and declaration catalog. Give guides stable `guideKey` values and keep reference selections and field names stable where applicable, so the indexes can relate equivalent content across editions. The build supplies the edition package and release to the declaration catalog automatically. If you also configure the catalog, use the same package and release.

A site without `edition` builds as before. An older static directory without indexes can be described separately as a legacy artifact with a known base, landing page, producer and file digests. It has no equivalent-page or field index. This descriptor records one self-contained build. It does not merge manuals or redirect readers between releases.
