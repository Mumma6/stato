import { createHash } from "node:crypto"
import * as path from "node:path"
import { codeBlocks, MarkdownBody } from "@stato/ui"
import { Array, Effect, Option, Predicate, Schema } from "effect"
import type { Markdown } from "effect/ui/html"
import { type ConfigEnv, loadConfigFromFile } from "vite"
import { ContentError } from "./ContentError.js"
import type { RenderablePage } from "./render.js"

export interface DiagramInput {
  readonly language: string
  readonly source: string
  readonly file: string
  readonly alt: string
}

/** The module runs in the build. Its SVG is served as a static public image. */
export interface DiagramRenderer {
  readonly language: string
  readonly render: (input: DiagramInput) => string | Promise<string>
}

export const diagramDirectory = "stato-diagrams"

const Renderer = Schema.Struct({
  language: Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9_-]*$/)),
  render: Schema.declare(Predicate.isFunction),
})

const Svg = Schema.Trim.check(Schema.isPattern(/^<svg(?:\s[^>]*|)>[\s\S]*<\/svg>$/iu))

const labelFor = (block: Markdown.CodeBlock) => {
  const alt = Option.getOrUndefined(block.meta)?.match(/^alt="([^"\p{Cc}]+)"$/u)?.[1]

  return alt?.trim() || block.value.match(/^\s*accTitle:\s*(\S[^\r\n]*)/mu)?.[1]?.trim()
}

export const renderDiagrams = Effect.fn("stato.renderDiagrams")(function* (
  pages: ReadonlyArray<RenderablePage>,
  root: string,
  base: string,
  entry: string | undefined,
  env: ConfigEnv,
  onDependencies: (paths: ReadonlyArray<string>) => void,
) {
  if (entry === undefined) {
    return { pages, resources: [] }
  }

  const file = path.resolve(root, entry)
  const failure = (cause: unknown) => {
    return new ContentError({
      source: file,
      detail: `Cannot load diagram renderer: ${cause instanceof Error ? cause.message : String(cause)}`,
    })
  }
  const loaded = yield* Effect.tryPromise({
    try: () => {
      return loadConfigFromFile(env, file, root, "silent")
    },
    catch: failure,
  })
  const renderer = yield* Schema.decodeUnknownEffect(Renderer, { onExcessProperty: "error" })(
    loaded?.config,
  ).pipe(Effect.mapError(failure))

  yield* Effect.sync(() => {
    return onDependencies([file, ...(loaded?.dependencies ?? [])])
  })

  const rendered = yield* Effect.forEach(pages, (page) => {
    return Effect.gen(function* () {
      if (page.body._tag !== "MarkdownBody") {
        return { page, resources: [] }
      }

      const blocks = Array.filter(codeBlocks(page.body.document.blocks), (block) => {
        return Option.contains(block.language, renderer.language)
      })
      const diagrams = yield* Effect.forEach(
        Array.dedupeWith(blocks, (left, right) => {
          return left.value === right.value && labelFor(left) === labelFor(right)
        }),
        (block, index) => {
          return Effect.gen(function* () {
            const alt = labelFor(block)
            const invalid = (cause: unknown) => {
              return new ContentError({
                source: page.document.source,
                detail: `${renderer.language} fence ${index + 1}${alt ? ` ("${alt}")` : ""}: ${cause instanceof Error ? cause.message : String(cause)}`,
              })
            }

            if (alt === undefined) {
              return yield* invalid(
                'Add alt="A description" to the code fence or an accTitle: line inside it.',
              )
            }

            const input: DiagramInput = {
              language: renderer.language,
              source: block.value,
              file: page.document.source,
              alt,
            }
            const result: unknown = yield* Effect.tryPromise({
              try: () => {
                return Promise.resolve(renderer.render(input))
              },
              catch: invalid,
            })
            const svg = yield* Schema.decodeUnknownEffect(Svg)(result).pipe(
              Effect.mapError(invalid),
            )
            const hash = createHash("sha256").update(svg).digest("hex")
            const fileName = `${diagramDirectory}/${hash}.svg`

            return {
              diagram: {
                language: renderer.language,
                source: block.value,
                alt,
                url: `${base}${fileName}`,
              },
              resource: { fileName, content: svg, contentType: "image/svg+xml; charset=utf-8" },
            }
          })
        },
      )

      return {
        page:
          diagrams.length === 0
            ? page
            : {
                ...page,
                body: new MarkdownBody({
                  ...page.body,
                  diagrams: Array.map(diagrams, ({ diagram }) => {
                    return diagram
                  }),
                }),
              },
        resources: Array.map(diagrams, ({ resource }) => {
          return resource
        }),
      }
    })
  })

  return {
    pages: Array.map(rendered, ({ page }) => {
      return page
    }),
    resources: Array.dedupeWith(
      Array.flatMap(rendered, ({ resources }) => {
        return resources
      }),
      (left: { readonly fileName: string }, right) => {
        return left.fileName === right.fileName
      },
    ),
  }
})
