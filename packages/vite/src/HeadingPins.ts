import { anchorIdPattern, reservedPageAnchors } from "@stato/core"
import { Array, Effect, HashSet, Match, Option } from "effect"
import type { Markdown } from "effect/ui/html"
import { ContentError } from "./ContentError.js"

const suffix = /\s+\{#([^{}]*)\}\s*$/u

const pin = (heading: Markdown.Heading) => {
  const end = Option.getOrUndefined(Array.last(heading.content))

  return end?._tag === "Text" ? suffix.exec(end.value) : null
}

const strip = (nodes: ReadonlyArray<Markdown.Block>): ReadonlyArray<Markdown.Block> => {
  return Array.map(nodes, (node) => {
    return Match.value(node).pipe(
      Match.tagsExhaustive({
        Heading: (heading) => {
          const match = pin(heading)
          const end = Option.getOrUndefined(Array.last(heading.content))

          if (match === null || end?._tag !== "Text") {
            return heading
          }

          return {
            ...heading,
            content: [
              ...Array.dropRight(heading.content, 1),
              { ...end, value: end.value.slice(0, match.index) },
            ],
          }
        },
        List: (list) => {
          return {
            ...list,
            items: Array.map(list.items, (item) => {
              return { ...item, blocks: strip(item.blocks) }
            }),
          }
        },
        Blockquote: (quote) => {
          return { ...quote, blocks: strip(quote.blocks) }
        },
        Island: (island) => {
          return { ...island, blocks: strip(island.blocks) }
        },
        Paragraph: (node) => {
          return node
        },
        CodeBlock: (node) => {
          return node
        },
        ThematicBreak: (node) => {
          return node
        },
        Table: (node) => {
          return node
        },
      }),
    )
  })
}

export const resolveHeadingPins = Effect.fnUntraced(function* (
  source: string,
  body: Markdown.Document,
  headings: ReadonlyArray<Markdown.Heading>,
  tocTitleId: string | undefined,
) {
  const pins = Array.map(headings, (heading) => {
    return pin(heading)?.[1]
  })
  const authored = [...pins, tocTitleId].filter((id) => {
    return id !== undefined
  })

  yield* Effect.reduce(
    authored,
    () => {
      return HashSet.fromIterable<string>(reservedPageAnchors)
    },
    (used, id) => {
      if (!anchorIdPattern.test(id) || HashSet.has(used, id)) {
        return Effect.fail(
          new ContentError({
            source,
            detail: `Invalid or duplicate anchor "#${id}". Use a unique combination of Unicode letters, marks, digits, underscores or hyphens.`,
          }),
        )
      }

      return Effect.succeed(HashSet.add(used, id))
    },
  )

  return {
    pins,
    body: Array.some(pins, (id) => {
      return id !== undefined
    })
      ? { ...body, blocks: strip(body.blocks) }
      : body,
  }
})
