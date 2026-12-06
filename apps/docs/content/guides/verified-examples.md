---
title: Verified examples
description: Validate JSON examples against Effect Schemas and verify selected TypeScript snippets before publishing.
order: 6
---

## Check a JSON example against a Schema

An empty JSON fence can display a file and validate its encoded input against a [selected Schema](./schema-references.md).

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

Type checking checks the snippet body using the selected tsconfig. Compiler errors report the source fence location and the local snippet line separately. Runtime assertions are not a substitute for checking types. Only run examples you trust, with deterministic test data and Layers for external dependencies. Use scoped Effects for resources and execute them at the snippet's explicit boundary.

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
npm install -D @effect/doctest@4.2.0 vitest@5.1.1 vite@8.3.8 typescript@5.9.3
```

The starter uses TypeScript 7 for ordinary configuration checks. Marked examples need the TypeScript 5.9.3 compiler API in the documentation project. If your project uses Stato 0.1.0, upgrade to 0.1.1 or later so the production build resolves this compiler.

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

Put marked TypeScript fences in the selected original files. The first example on this page is a real marked fence: it uses `import.meta.vitest` after the language and assertions written as trailing comments. Adapt imports to your file location; imports resolve from the original Markdown or TypeScript source, not a temporary test directory.

Run `npm exec -- vitest run` to execute collected examples. Add the build gate below when publishing must also require separate type checks. Every source selected by the gate must contain at least one marked example, and the selected Vitest configuration must register the official plugin.

Stato checks marked examples against the selected tsconfig using virtual modules beside their logical source. The official doctest plugin evaluates the runtime assertions.

## Generate TypeScript references

Install the parser and its `tsx` peer in the docs project:

```sh
npm install -D @effect/docgen@4.2.0 tsx@4.23.15 typescript@5.9.3
```

Select a source file, title and route in `stato.config.ts`:

```ts
export default {
  site: { title: "My project" },
  typescriptReferences: [
    {
      source: "src/greeting.ts",
      title: "Greeting API",
      route: "/reference/greeting/",
    },
  ],
}
```

The adapter uses Effect’s public parser to read TypeScript source without evaluating the module. Use TypeScript 5.9.3 in the docs project that runs this parser. Markdown and static Schema references can use the compiler from the configuration guide.

Descriptions and examples use Stato's supported Markdown syntax. Raw HTML is rejected. JSDoc inline link tags are currently rejected with a diagnostic; use Markdown links to documentation routes. Generated headings, signatures, declaration positions, navigation and links pass through the same pipeline as authored guides. Source checking remains the consumer project's responsibility.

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

Use the compatible tooling above and select your actual example files. The selected Vitest configuration must register the official doctest plugin. Every selected file must contain at least one marked example. Stato first type-checks those fences, then runs their collected tests in a separate process. A failure prevents generated production output. Unselected source files and test suites are excluded from execution.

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
npm install -D @effect/doctest@4.2.0 typescript@5.9.3
```

```ts
verification: {
  mode: "type",
  sources: ["content/examples.md"],
  tsconfig: "tsconfig.json",
}
```

An existing runtime suite can use its current Vitest configuration with the official doctest plugin and includeSource patterns. Point the Stato runtime gate at that same configuration, or run the suite independently in CI.

A production build with verification enabled emits `stato-examples.json` with the source path, fence line, snippet line, selected mode and outcome. Files selected with no marked examples fail the gate. Type errors include compiler codes and snippet locations. Runtime failures include the selected Vitest run's report. Ordinary code fences and references do not run example code. A configured runtime check evaluates only the selected example modules and their imports, so use deterministic dependencies and test Layers.
