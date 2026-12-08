---
title: Verified examples
description: Validate JSON examples against Effect Schemas and verify selected TypeScript snippets before publishing.
order: 6
---

## Check a JSON example against a Schema

The [library project](./change-an-api-contract.md) registers the request Schema as `RegisterReader`. Its guide displays `requests/register-reader.json` in an empty fence. The `verify` attribute checks the file against the same Schema that accepts requests.

````md
```json source="requests/register-reader.json" verify="@ref/schema:RegisterReader"
```
````

The `source` path is relative to the project root. `verify` takes the Schema's stable identity, without a fragment. Stato reads the file once and uses the same text for validation, HTML and Markdown. The Schema decoder must run without application services. This check needs no separate test runner.

`stato check` and `stato build` report malformed JSON, missing or unpublished Schema selections, and decoder failures for all loaded examples in one run. The dev server keeps showing the example while you edit the contract or request. [Try the contract-change walkthrough](./change-an-api-contract.md).

Run `stato check --json` in CI. Each failing example has a diagnostic with the guide in `source`, the file it displays in `exampleFile`, and the selected Schema in `reference`. The `issues` array lists each Schema error with its message and path. For example, `["readers", 0, "name"]` points to the first reader's name. A root-level error has an empty path. A failure before decoding, such as malformed JSON, has no field issues.

## Verify what readers copy

Stato uses the official Effect doctest plugin for explicitly marked TypeScript fences. Relative imports resolve from the original Markdown or TypeScript file.

This example imports the same source used by our generated [Greeting API](/reference/greeting/).

```ts import.meta.vitest name="calls real code from Markdown"
import { greet } from "../../fixtures/greeting.js"
greet("Stato") // => "Hello, Stato!"
```

## Keep verification explicit

This page uses the production-build verification gate. A failing assertion points to the source file and test name. A type error points to the fence and the line inside the snippet.

Use type checks to catch a changed signature and runtime assertions to catch a changed result. Supply deterministic data and test Layers for external dependencies.

## Provide a test Layer

Use a small Layer to control the values an Effect reads. The example runs the Effect at the marked fence's explicit execution boundary.

```ts import.meta.vitest name="provides a deterministic test layer"
import { Context, Effect, Layer } from "effect"

class GreetingPrefix extends Context.Service<GreetingPrefix, { readonly text: string }>()(
  "example/GreetingPrefix",
) {}

const testPrefix = Layer.succeed(GreetingPrefix, { text: "Hello" })
const message = Effect.gen(function* () {
  const prefix = yield* GreetingPrefix

  return `${prefix.text}, documentation!`
})

Effect.runSync(Effect.provide(message, testPrefix)) // => "Hello, documentation!"
```

## Set up verification in your site

Install [Stato](./getting-started.md), then add the compatible test tools and compiler:

```sh
npm install -D --save-exact @effect/doctest@4.2.1 vitest@5.1.1 vite@8.3.8 typescript@5.9.3
```

The starter uses TypeScript 7 for ordinary configuration checks. Marked examples need the TypeScript 5.9.3 compiler API in the documentation project for the type-checking step.

Pin Vite alongside Vitest to keep the optional test toolchain aligned with the supported integration. No separate Vite site config is needed.

Create `vitest.config.ts` using the official plugin:

```ts
import { plugin } from "@effect/doctest/Plugin"
import { defineConfig } from "vitest/config"

export default defineConfig({
  plugins: [plugin()],
  test: {
    includeSource: ["content/**/*.md", "src/**/*.ts"],
  },
})
```

Follow the [tsconfig example](./configuration.md#check-configuration-with-typescript) using the compiler version installed above. Include `vitest.config.ts` to check it alongside your site configuration.

Create `content/examples.md` in your site with this complete page. The comment after the call gives the expected result.

````md
---
title: Loan periods
---

A magazine loan lasts one week.

```ts import.meta.vitest name="magazine loan period"
const loanPeriods = { book: 21, magazine: 7 }
loanPeriods.magazine // => 7
```
````

When a library already exports the function or value, import it from the snippet instead of redefining it there. Relative imports resolve from the Markdown file. The greeting example above imports the function behind the generated reference.

Run `npm exec -- vitest run` to execute collected examples. Add the build gate below when publishing must also require separate type checks. Every source selected by the gate must contain at least one marked example, and the selected Vitest configuration must register the official plugin.

Stato checks marked examples against the selected tsconfig using virtual modules beside their logical source. The official doctest plugin evaluates the runtime assertions.

## Generate TypeScript references

To publish signatures and JSDoc for a library module, follow [Document a TypeScript library](./typescript-references.md). You can add example verification independently.

## Require verification before a production build

Enable the optional build gate in `stato.config.ts`:

```ts
import type { StatoConfig } from "stato-docs"

export default {
  site: { title: "My project" },
  verification: {
    sources: ["content/examples.md"],
    tsconfig: "tsconfig.json",
    vitestConfig: "vitest.config.ts",
  },
} satisfies StatoConfig
```

Use the compatible tooling above and select your actual example files. In the default mode, Stato type-checks the selected fences, then runs their collected tests in a separate process. A failure prevents generated production output. Unselected source files and test suites are excluded from execution.

This policy is opt-in. Ordinary Markdown needs no test setup. Development preview does not run verification automatically; use your test command while authoring. Production builds verify again. The child process has a 60-second limit and is released through an Effect Scope on failure or cancellation.

Example files, their imports and Vitest configuration are trusted executable code. Supply controlled test Layers and avoid production services or credentials. Reference generation remains definition-only; explicit example verification is a separate execution workflow. Stato’s own docs enable this policy for their Markdown and JSDoc examples.

## Display the source that is verified

This is the actual module imported by the examples above and selected by this site's verification gate:

```ts source="fixtures/greeting.ts"
```

The source fence reads the file without evaluating it. The separate verification gate checks the marked examples in the selected original files. Code display and test execution are explicit, independent choices; neither a source fence nor syntax highlighting makes arbitrary code verified.

## Adopt verification in stages

Set `mode: "type"` and give Stato the marked sources and your `tsconfig` to type-check without running examples. Set `mode: "runtime"` with `vitestConfig` to use your existing doctest-enabled Vitest project without the additional compiler check. The default `"both"` requires both configurations.

For type-only verification, install the two direct development dependencies below. Keep your existing application build and test commands.

```sh
npm install -D --save-exact @effect/doctest@4.2.1 typescript@5.9.3
```

```ts
verification: {
  mode: "type",
  sources: ["content/examples.md"],
  tsconfig: "tsconfig.json",
}
```

An existing runtime suite can use its current Vitest configuration with the official doctest plugin and includeSource patterns. Point the Stato runtime gate at that same configuration, or run the suite independently in CI.

A production build with verification enabled emits `stato-examples.json` with the source path, fence line, snippet line, selected mode and outcome. Files selected with no marked examples fail the gate. Type errors include compiler codes and snippet locations. Runtime failures include the selected Vitest report.

## Find checks for a published guide

Enable `declarationCatalog` and set a stable `guideKey` on the guide. When the production gate passes, the catalog lists each checked Markdown example from that guide with its source path, fence and snippet lines, mode and SHA-256 digest. If the guide includes an entire selected TypeScript file using a source fence, the catalog can also list checks from that file's marked JSDoc.

Compare these entries with `stato-examples.json`. Its existing fields still report every selected check, including those without a published guide. A successful entry covers the marked snippet at that source location. Ordinary fences, included regions and source contents that differ from the checked digest carry no success claim. Preview skips the gate and emits no program-check success.
