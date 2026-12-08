---
title: Static diagrams
description: Render Mermaid fences during the build while preserving their editable Markdown source.
---

## Write the diagram

A fenced `mermaid` block is ordinary code until you configure a **diagram renderer**. Readers can use the generated image and full-size link without JavaScript. The image has alternative text and a keyboard-focusable scroll region for wide diagrams.

```mermaid
flowchart LR
  accTitle: Release documentation workflow
  A[Change a contract] --> B[Check examples] --> C[Publish static docs]
```

## Register the renderer

Set `diagramRenderer: "./diagrams.mts"` in `stato.config.ts`. The selected module's default export supplies a fenced language and a `render(input)` function that returns an SVG string or a Promise for one. The input has `language`, `source`, `file` and `alt` properties. Supply alternative text in `alt="Description"` fence metadata or a Mermaid `accTitle:` line. The module runs in the build environment and must be trusted, along with the SVG it produces. Use Mermaid's strict security mode and keep its version pinned.

From your docs project, install the packages the renderer imports.

```sh
npm install -D --save-exact @mermaid-js/mermaid-cli@11.12.0 effect@4.2.1 @effect/platform-node@4.2.1
```

Mermaid CLI needs Chromium in the build environment. Install it in CI and set `PUPPETEER_EXECUTABLE_PATH` to the executable if Puppeteer cannot find its downloaded browser. On a host where you cannot install a browser, link to an SVG generated before the docs build. [Mermaid CLI](https://github.com/mermaid-js/mermaid-cli)

Save this module as `diagrams.mts` beside `stato.config.ts`.

```ts
import { run } from "@mermaid-js/mermaid-cli"
import { Effect, FileSystem, Path } from "effect"
import { NodeServices } from "@effect/platform-node"
import type { DiagramRenderer } from "stato-docs/vite"

export default {
  language: "mermaid",
  render({ source }) {
    return Effect.runPromise(Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fileSystem.makeTempDirectoryScoped()
      const input = path.join(directory, "diagram.mmd")
      const output: `${string}.svg` = `${path.join(directory, "diagram")}.svg`

      yield* fileSystem.writeFileString(input, source)
      yield* Effect.tryPromise({
        try: () => {
          return run(input, output, {
            quiet: true,
            parseMMDOptions: {
              mermaidConfig: { deterministicIds: true, deterministicIDSeed: "stato", securityLevel: "strict", flowchart: { htmlLabels: false, useMaxWidth: false } },
            },
          })
        },
        catch: (cause) => {
          return cause instanceof Error ? cause : new Error(String(cause))
        },
      })

      return yield* fileSystem.readFileString(output)
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)))
  },
} satisfies DiagramRenderer
```

## Check the result

Run `npm run build` and `npm run preview`. Open the page containing the fence and follow the full-size image link. Its **View Markdown** version preserves the editable diagram source.

Stato reports a bad diagram against the Markdown file and fence. Changes to content and renderer imports trigger a development rebuild. SVGs are emitted under `stato-diagrams/` using the output bytes as their cache key, under the configured deployment base. Keep the renderer, fonts and diagram IDs fixed to get repeatable bytes. Markdown exports keep the source fence. No renderer code ships to browsers.

The diagram renderer is a build-only extension for a fenced language and one image output. For broader Markdown content, see [components](./components.md) and [theme tokens](./customization.md).
