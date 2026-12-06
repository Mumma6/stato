---
title: Toolchain compatibility
description: Choose Node, TypeScript and Effect versions for the Stato integrations you use.
---

Install a specific Stato version for repeatable builds. The [release workflow](https://github.com/Mumma6/stato/actions/workflows/publish-npm.yml) tests the same packed archive on Node 24.15 and Node 26. The package declares Node `^24.15.0 || >=26.0.0`. These pins apply to `stato-docs@0.1.7`. Run `npm ls stato-docs effect typescript` in your docs project before choosing the row for your integration.

| Workflow                             | Versions and boundaries                                                                                                                                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Markdown only                        | The package supplies Effect internally. A handwritten configuration needs no optional libraries. The typed starter uses TypeScript 7.0.2.                                                                    |
| Static Schema and static embeds      | The original app package may use Effect 4.1.0 with Stato's Effect 4.2.0. The archive test imports compiled workspace exports and type-checks `satisfies References`.                                         |
| HttpApi and RPC, OpenAPI and OpenRPC | Use Effect 4.2.0 declarations with this toolchain. Static generation inspects selected modules and emits downloads.                                                                                          |
| Schema and HttpApi explorers         | Pin Effect 4.2.0 in the docs and the browser-visible contracts. Register browser-safe modules explicitly. Cross-version static Schema compatibility does not extend to explorers.                            |
| TypeScript extraction                | The optional adapter uses `@effect/docgen@4.2.0` and the TypeScript 5.9.3 compiler API.                                                                                                                      |
| Marked examples                      | Type checks use the TypeScript 5.9.3 compiler API with `@effect/doctest@4.2.0`. Runtime checks use the doctest Vitest plugin and Vitest 5.1.1. TypeScript 7.0.2 remains the ordinary typed-starter compiler. |

Use [the workspace Schema walkthrough](./workspace-schema.md) for a built application package. An import error naming a missing `dist` file is resolved by building the dependency. If the definition itself cannot be inspected, try the known compatible Effect pin for that integration in the fixture, and check that all original modules come from definition-only exports.

For a machine-readable version label, open `/stato-site.json` on the official documentation site. Its top-level `version` identifies the manifest format. The npm version is in `release.version` for a release build.
