import * as path from "node:path"
import {
  codeBlocks,
  codeLineAnnotationSuffix,
  codeLineAnnotations,
  MarkdownBody,
  markdownFacts,
} from "@stato/ui"
import { Array, Effect, FileSystem, HashMap, Match, Option, Schema } from "effect"
import type { Markdown } from "effect/ui/html"
import { type CodeSourceEvidence, codeExampleEvidence } from "./CodeExampleEvidence.js"
import { selectCodeRegion } from "./CodeRegions.js"
import { ContentError } from "./content.js"
import type { RenderablePage } from "./render.js"
import { InvalidSchemaExamples, verifySchemaExample } from "./SchemaExample.js"
import { sourceDigest } from "./SourceDigest.js"

const SourceMetadata = Schema.Struct({
  source: Schema.String,
  region: Schema.optional(Schema.String),
  reference: Schema.optional(Schema.String),
})
const sourceMetadataPattern =
  /^source="(?<source>[^"\\\p{Cc}]+)"(?: +region="(?<region>[A-Za-z0-9_-]+)")?(?: +verify="(?<reference>@ref\/schema:[^"\\\s?#\p{Cc}]+)")?$/u

const outside = (root: string, file: string) => {
  const relative = path.relative(root, file)

  return relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)
}

const replaceBlocks = (
  blocks: ReadonlyArray<Markdown.Block>,
  replacements: HashMap.HashMap<Markdown.CodeBlock, Markdown.CodeBlock>,
): ReadonlyArray<Markdown.Block> => {
  return Array.map(blocks, (block) => {
    return Match.value(block).pipe(
      Match.tagsExhaustive({
        CodeBlock: (block) => {
          return Option.getOrElse(HashMap.get(replacements, block), () => {
            return block
          })
        },
        List: (block) => {
          return {
            ...block,
            items: Array.map(block.items, (item) => {
              return { ...item, blocks: replaceBlocks(item.blocks, replacements) }
            }),
          }
        },
        Blockquote: (block) => {
          return { ...block, blocks: replaceBlocks(block.blocks, replacements) }
        },
        Island: (block) => {
          return { ...block, blocks: replaceBlocks(block.blocks, replacements) }
        },
        Heading: (block) => {
          return block
        },
        Paragraph: (block) => {
          return block
        },
        Table: (block) => {
          return block
        },
        ThematicBreak: (block) => {
          return block
        },
      }),
    )
  })
}

/** Read selected files as text, then reuse native Markdown code rendering and highlighting. */
export const loadCodeSources = Effect.fn("stato.loadCodeSources")(function* (
  root: string,
  content: string,
  pages: ReadonlyArray<RenderablePage>,
  development: boolean,
  schemas: HashMap.HashMap<string, Schema.Top>,
  onDependencies: (paths: ReadonlyArray<string>) => void,
  recordExamples = false,
) {
  const fileSystem = yield* FileSystem.FileSystem

  const visiblePages = Array.filter(pages, (page) => {
    return development || !page.document.metadata.draft
  })

  const requests = Array.flatten(
    yield* Effect.forEach(
      visiblePages,
      Effect.fnUntraced(function* (page) {
        if (page.body._tag !== "MarkdownBody") {
          return []
        }

        return yield* Effect.forEach(
          Array.filter(codeBlocks(page.body.document.blocks), (block) => {
            return (
              Option.isSome(block.meta) && /^(?:source|verify)(?:\s|=|$)/.test(block.meta.value)
            )
          }),
          Effect.fnUntraced(function* (block, index) {
            const metadata = Option.isSome(block.meta) ? block.meta.value : undefined
            const annotations = metadata?.match(codeLineAnnotationSuffix)?.[1]
            const { source, region, reference } = yield* Schema.decodeUnknownEffect(SourceMetadata)(
              metadata?.replace(codeLineAnnotationSuffix, "").match(sourceMetadataPattern)?.groups,
            ).pipe(
              Effect.mapError(() => {
                return new ContentError({
                  source: page.document.source,
                  detail:
                    'Code source requires exactly source="project/relative/file", optionally followed by region="name" or verify="@ref/schema:Name" on a JSON fence.',
                })
              }),
            )

            if (reference !== undefined && region !== undefined) {
              return yield* new ContentError({
                source: page.document.source,
                detail: `Code source "${source}" cannot combine region and verify. Select the whole JSON file for Schema verification.`,
              })
            }

            if (reference !== undefined && !Option.contains(block.language, "json")) {
              return yield* new ContentError({
                source: page.document.source,
                detail: `Code source "${source}" must use a json fence to verify against ${reference}.`,
              })
            }

            const file = path.resolve(root, source)

            if (path.isAbsolute(source) || outside(root, file)) {
              return yield* new ContentError({
                source: page.document.source,
                detail: `Code source "${source}" must stay inside the project root.`,
              })
            }

            if (block.value.trim() !== "") {
              return yield* new ContentError({
                source: page.document.source,
                detail: `Code source "${source}" requires an empty fence body; edit the source file instead.`,
              })
            }

            return {
              file,
              source,
              region,
              reference,
              owner: page.document.source,
              block,
              fence: index + 1,
              annotations,
            }
          }),
        )
      }),
    ),
  )

  const requestedPaths = Array.dedupe(
    Array.map(requests, (request) => {
      return request.file
    }),
  )

  // Register missing files too, so creating or repairing one can recover development.
  yield* Effect.sync(() => {
    return onDependencies(
      development
        ? Array.dedupe([...requestedPaths, ...Array.map(requestedPaths, path.dirname)])
        : requestedPaths,
    )
  })

  if (requests.length === 0) {
    return {
      pages,
      dependencies: requestedPaths,
      examples: recordExamples ? codeExampleEvidence(visiblePages) : [],
    }
  }

  const realRoot = yield* fileSystem.realPath(root)

  const files = yield* Effect.forEach(
    Array.dedupeWith(requests, (left, right) => {
      return left.file === right.file
    }),
    Effect.fnUntraced(function* (request) {
      const realFile = yield* fileSystem.realPath(request.file).pipe(
        Effect.mapError((cause) => {
          return new ContentError({
            source: request.owner,
            detail: `Cannot resolve code source "${request.source}": ${cause.message}`,
          })
        }),
      )

      if (outside(realRoot, realFile)) {
        return yield* new ContentError({
          source: request.owner,
          detail: `Code source "${request.source}" resolves outside the project root.`,
        })
      }

      return { ...request, realFile }
    }),
  )
  const sourcePaths = Array.dedupe([
    ...requestedPaths,
    ...Array.map(files, (file) => {
      return file.realFile
    }),
  ])

  const dependencies = development
    ? Array.dedupe([...sourcePaths, ...Array.map(sourcePaths, path.dirname)])
    : sourcePaths

  yield* Effect.sync(() => {
    return onDependencies(dependencies)
  })

  const contents = HashMap.fromIterable(
    yield* Effect.forEach(
      files,
      Effect.fnUntraced(function* (request) {
        const text = yield* Effect.gen(function* () {
          const information = yield* fileSystem.stat(request.realFile)

          if (information.type !== "File" || information.size > BigInt(256 * 1024)) {
            return yield* new ContentError({
              source: request.owner,
              detail: `Code source "${request.source}" must be a regular text file no larger than 256 KiB.`,
            })
          }

          return yield* fileSystem.readFileString(request.realFile)
        }).pipe(
          Effect.mapError((cause) => {
            return cause instanceof ContentError
              ? cause
              : new ContentError({
                  source: request.owner,
                  detail: `Cannot read code source "${request.source}": ${cause.message}`,
                })
          }),
        )

        return [request.file, text] as const
      }),
    ),
  )

  if (!development) {
    yield* Effect.validate(
      requests,
      ({ owner, source, reference, file }) => {
        return reference === undefined
          ? Effect.void
          : verifySchemaExample(
              path.relative(root, path.resolve(content, owner)),
              source,
              reference,
              Option.getOrThrow(HashMap.get(contents, file)),
              HashMap.get(schemas, reference.slice("@ref/".length)),
            )
      },
      { discard: true },
    ).pipe(
      Effect.mapError((diagnostics) => {
        return new InvalidSchemaExamples({ diagnostics })
      }),
    )
  }

  const prepared = yield* Effect.forEach(
    requests,
    Effect.fnUntraced(function* (request) {
      const value = Option.getOrThrow(HashMap.get(contents, request.file))
      const source = path.relative(root, request.file).split(path.sep).join("/")
      const evidence: CodeSourceEvidence = {
        source,
        ...(recordExamples && request.region === undefined && source.endsWith(".ts")
          ? { sha256: sourceDigest(value) }
          : {}),
        ...(request.reference === undefined
          ? {}
          : {
              reference: request.reference,
              verified: !development,
            }),
      }

      if (request.region === undefined) {
        return {
          block: request.block,
          replacement: {
            ...request.block,
            meta: Option.fromUndefinedOr(request.annotations),
            value,
          },
          evidence,
        }
      }

      const selected = yield* Effect.fromResult(selectCodeRegion(value, request.region)).pipe(
        Effect.mapError((detail) => {
          return new ContentError({
            source: request.owner,
            detail: `Code source fence ${request.fence} (source="${request.source}" region="${request.region}"): ${detail}`,
          })
        }),
      )

      return {
        block: request.block,
        replacement: {
          ...request.block,
          meta: Option.some(
            `stato-source-lines=${selected.startLine}:${selected.endLine}${request.annotations === undefined ? "" : ` ${request.annotations}`}`,
          ),
          value: selected.text,
        },
        evidence: {
          ...evidence,
          region: {
            name: request.region,
            startLine: selected.startLine,
            endLine: selected.endLine,
          },
        },
      }
    }),
  )
  const replacements = HashMap.fromIterable(
    Array.map(prepared, ({ block, replacement }) => {
      return [block, replacement] as const
    }),
  )
  const examples = recordExamples
    ? codeExampleEvidence(
        visiblePages,
        HashMap.fromIterable(
          Array.map(prepared, ({ block, evidence }) => {
            return [block, evidence] as const
          }),
        ),
      )
    : []

  yield* Effect.forEach(
    visiblePages,
    Effect.fnUntraced(function* (page) {
      if (page.body._tag !== "MarkdownBody") {
        return
      }

      yield* Effect.forEach(
        codeBlocks(page.body.document.blocks),
        (block, index) => {
          const resolved = Option.getOrElse(HashMap.get(replacements, block), () => {
            return block
          })

          return Effect.fromResult(codeLineAnnotations(resolved)).pipe(
            Effect.mapError((detail) => {
              return new ContentError({
                source: page.document.source,
                detail: `Code fence ${index + 1}: ${detail}`,
              })
            }),
          )
        },
        { discard: true },
      )
    }),
    { discard: true },
  )

  return {
    dependencies,
    examples,
    pages: Array.map(pages, (page) => {
      if (
        page.body._tag !== "MarkdownBody" ||
        !Array.some(requests, (request) => {
          return request.owner === page.document.source
        })
      ) {
        return page
      }

      const document = { blocks: replaceBlocks(page.body.document.blocks, replacements) }

      return {
        ...page,
        document: { ...page.document, text: markdownFacts(document).text },
        body: new MarkdownBody({ document }),
      }
    }),
  }
})
