import * as path from "node:path"
import { codeBlocks, MarkdownBody, markdownFacts } from "@stato/ui"
import { Array, Effect, FileSystem, HashMap, Match, Option, Schema } from "effect"
import type { Markdown } from "effect/ui/html"
import { ContentError } from "./content.js"
import type { RenderablePage } from "./render.js"
import { InvalidSchemaExamples, verifySchemaExample } from "./SchemaExample.js"

const SourceMetadata = Schema.Struct({
  source: Schema.String,
  reference: Schema.optional(Schema.String),
})
const sourceMetadataPattern =
  /^source="(?<source>[^"\\\p{Cc}]+)"(?: +verify="(?<reference>@ref\/schema:[^"\\\s?#\p{Cc}]+)")?$/u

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
) {
  const fileSystem = yield* FileSystem.FileSystem

  const requests = Array.flatten(
    yield* Effect.forEach(
      pages,
      Effect.fnUntraced(function* (page) {
        if (page.body._tag !== "MarkdownBody" || (!development && page.document.metadata.draft)) {
          return []
        }

        return yield* Effect.forEach(
          Array.filter(codeBlocks(page.body.document.blocks), (block) => {
            return (
              Option.isSome(block.meta) && /^(?:source|verify)(?:\s|=|$)/.test(block.meta.value)
            )
          }),
          Effect.fnUntraced(function* (block) {
            const { source, reference } = yield* Schema.decodeUnknownEffect(SourceMetadata)(
              Option.isSome(block.meta)
                ? block.meta.value.match(sourceMetadataPattern)?.groups
                : undefined,
            ).pipe(
              Effect.mapError(() => {
                return new ContentError({
                  source: page.document.source,
                  detail:
                    'Code source requires exactly source="project/relative/file", optionally followed by verify="@ref/schema:Name" on a JSON fence.',
                })
              }),
            )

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

            return { file, source, reference, owner: page.document.source, block }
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
    return { pages, dependencies: requestedPaths }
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

  const replacements = HashMap.fromIterable(
    Array.map(requests, (request) => {
      return [
        request.block,
        {
          ...request.block,
          meta: Option.none(),
          value: Option.getOrThrow(HashMap.get(contents, request.file)),
        },
      ] as const
    }),
  )

  return {
    dependencies,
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
