import * as path from "node:path"
import type { DocumentLink } from "@stato/core"
import { Array, Effect, type FileSystem, Ref, Schema } from "effect"
import type { Markdown } from "effect/ui/html"
import { ContentError } from "./ContentError.js"

export const PartialIsland = Schema.Struct({ source: Schema.String })

type PartialLink = NonNullable<DocumentLink["partial"]>
type ReadPartial = (
  source: string,
  markdown: string,
) => Effect.Effect<Markdown.Document, ContentError>

const useLinkOrigin = Effect.fnUntraced(function* (
  block: Markdown.Block,
  rebase: (url: string) => Effect.Effect<string>,
): Effect.fn.Return<Markdown.Block> {
  const inlines = (
    nodes: ReadonlyArray<Markdown.Inline>,
  ): Effect.Effect<ReadonlyArray<Markdown.Inline>> => {
    return Effect.forEach(
      nodes,
      Effect.fnUntraced(function* (node): Effect.fn.Return<Markdown.Inline> {
        switch (node._tag) {
          case "Image":
            return { ...node, url: yield* rebase(node.url) }
          case "Link":
            return { ...node, url: yield* rebase(node.url), content: yield* inlines(node.content) }
          case "Emphasis":
          case "Strong":
          case "Strikethrough":
          case "InlineIsland":
            return { ...node, content: yield* inlines(node.content) }
          default:
            return node
        }
      }),
    )
  }
  switch (block._tag) {
    case "Heading":
    case "Paragraph":
      return { ...block, content: yield* inlines(block.content) }
    case "Table": {
      const row = Effect.fnUntraced(function* (row: typeof block.headerRow) {
        return {
          ...row,
          cells: yield* Effect.forEach(
            row.cells,
            Effect.fnUntraced(function* (cell) {
              return { ...cell, content: yield* inlines(cell.content) }
            }),
          ),
        }
      })

      return {
        ...block,
        headerRow: yield* row(block.headerRow),
        bodyRows: yield* Effect.forEach(block.bodyRows, row),
      }
    }
    case "Island":
      return block.name === "Card" && block.attributes.href !== undefined
        ? {
            ...block,
            attributes: { ...block.attributes, href: yield* rebase(block.attributes.href) },
          }
        : block
    default:
      return block
  }
})

/** Expand before allocating anchors. Link tokens distinguish identical targets in different partials. */
export const expandPartials = Effect.fn("stato.expandPartials")(function* (
  document: Markdown.Document,
  owner: string,
  root: string,
  fileSystem: FileSystem.FileSystem,
  parse: ReadPartial,
) {
  const links = yield* Ref.make<ReadonlyArray<PartialLink>>([])
  const dependencies = yield* Ref.make<ReadonlyArray<string>>([])

  const walk = (
    blocks: ReadonlyArray<Markdown.Block>,
    chain: ReadonlyArray<string>,
  ): Effect.Effect<ReadonlyArray<Markdown.Block>, ContentError> => {
    const sourcePath = chain.at(-1) ?? owner
    const failure = (detail: string, next?: string) => {
      return new ContentError({
        source: owner,
        code: "stato.markdown-partial",
        detail: `${detail} Include chain: ${(next === undefined ? chain : [...chain, next]).join(" → ")}.`,
      })
    }

    return Effect.forEach(
      blocks,
      Effect.fnUntraced(function* (block): Effect.fn.Return<
        ReadonlyArray<Markdown.Block>,
        ContentError
      > {
        switch (block._tag) {
          case "Island": {
            if (block.name !== "Include") {
              const children = yield* walk(block.blocks, chain)
              const parent = { ...block, blocks: children }

              return [yield* rebase(parent, chain, sourcePath)]
            }

            const requested = block.attributes.source ?? ""
            const relative = path.posix.normalize(
              path.posix.join(path.posix.dirname(sourcePath), requested),
            )

            if (
              block.blocks.length > 0 ||
              !requested.endsWith(".partial.md") ||
              /[\\:#?\p{Cc}]/u.test(requested) ||
              path.posix.isAbsolute(requested) ||
              relative === ".." ||
              relative.startsWith("../")
            ) {
              return yield* failure(
                `Use a standalone Include with a relative .partial.md path inside the content root: "${requested}".`,
              )
            }

            if (chain.includes(relative)) {
              return yield* failure("Circular Markdown include.", relative)
            }

            const file = path.join(root, relative)
            const markdown = yield* Effect.gen(function* () {
              const real = yield* fileSystem.realPath(file)

              if (real !== file || (yield* fileSystem.stat(file)).type !== "File") {
                return yield* failure(
                  "Markdown partial must be a regular file inside the content root, without symbolic links.",
                  relative,
                )
              }

              return yield* fileSystem.readFileString(file)
            }).pipe(
              Effect.mapError((cause) => {
                return cause instanceof ContentError
                  ? cause
                  : failure(`Cannot read Markdown partial: ${cause.message}`, relative)
              }),
            )
            yield* Ref.update(dependencies, Array.append(file))

            const included = yield* parse(relative, markdown).pipe(
              Effect.mapError((cause) => {
                return failure(cause.detail, relative)
              }),
            )

            return yield* walk(included.blocks, [...chain, relative])
          }
          case "List": {
            const items = yield* Effect.forEach(block.items, (item) => {
              return Effect.map(walk(item.blocks, chain), (blocks) => {
                return { ...item, blocks }
              })
            })

            return [{ ...block, items }]
          }
          case "Blockquote":
            return [{ ...block, blocks: yield* walk(block.blocks, chain) }]
          default:
            return [yield* rebase(block, chain, sourcePath)]
        }
      }),
    ).pipe(Effect.map(Array.flatten))
  }

  const rebase = (block: Markdown.Block, chain: ReadonlyArray<string>, sourcePath: string) => {
    return chain.length === 1
      ? Effect.succeed(block)
      : useLinkOrigin(block, (target) => {
          return Ref.modify(links, (entries) => {
            return [`#stato-partial:${entries.length}`, [...entries, { target, sourcePath, chain }]]
          })
        })
  }

  const blocks = yield* walk(document.blocks, [owner])

  return {
    document: { ...document, blocks },
    links: yield* Ref.get(links),
    dependencies: Array.dedupe(yield* Ref.get(dependencies)),
  }
})
