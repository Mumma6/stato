import { Array, Data, Effect, Match } from "effect"
import type { Markdown } from "effect/ui/html"

export class InvalidContentComponent extends Data.TaggedError("InvalidContentComponent")<{
  readonly source: string
  readonly detail: string
}> {
  override get message() {
    return `${this.source}: ${this.detail}`
  }
}

export const codeBlocks = (
  blocks: ReadonlyArray<Markdown.Block>,
): ReadonlyArray<Markdown.CodeBlock> => {
  return Array.flatMap(blocks, (block) => {
    return Match.value(block).pipe(
      Match.tagsExhaustive({
        CodeBlock: (block) => {
          return [block]
        },
        List: (block) => {
          return Array.flatMap(block.items, (item) => {
            return codeBlocks(item.blocks)
          })
        },
        Blockquote: (block) => {
          return codeBlocks(block.blocks)
        },
        Island: (block) => {
          return codeBlocks(block.blocks)
        },
        Heading: () => {
          return []
        },
        Paragraph: () => {
          return []
        },
        Table: () => {
          return []
        },
        ThematicBreak: () => {
          return []
        },
      }),
    )
  })
}

/** Validate composition, beyond the upstream attribute schemas. */
export const validateContentComponents = Effect.fn("stato.validateContentComponents")(function* (
  source: string,
  document: Markdown.Document,
) {
  const walk = (
    blocks: ReadonlyArray<Markdown.Block>,
    parent = "",
    insideTabs = false,
  ): ReadonlyArray<string> => {
    return Array.flatMap(blocks, (block) => {
      return Match.value(block).pipe(
        Match.tag("Island", (island) => {
          const children = Array.filter(island.blocks, (block) => {
            return block._tag === "Island"
          })
          const expectedChild = island.name === "Tabs" ? "Tab" : "Step"
          const titles = Array.map(children, (child) => {
            return child.attributes.title
          })

          const isTreeContainer = island.name === "FileTree" || island.name === "TreeDirectory"
          const isTreeEntry = island.name === "TreeFile" || island.name === "TreeDirectory"

          return [
            ...(isTreeEntry && parent !== "FileTree" && parent !== "TreeDirectory"
              ? [`${island.name} must be a direct child of FileTree or TreeDirectory.`]
              : []),
            ...(isTreeContainer &&
            (children.length !== island.blocks.length ||
              (island.name === "FileTree" && children.length === 0) ||
              Array.some(children, (child) => {
                return child.name !== "TreeDirectory" && child.name !== "TreeFile"
              }))
              ? [`${island.name} accepts only TreeDirectory and TreeFile children.`]
              : []),
            ...(island.name === "TreeFile" && island.blocks.length > 0
              ? ["TreeFile cannot contain content."]
              : []),
            ...(island.name === "Schema" && island.attributes.explore === "true" && insideTabs
              ? [
                  "Interactive Schema explorers must be outside Tabs. Static Schema embeds remain supported in panels.",
                ]
              : []),
            ...(island.name === "Schema" && island.blocks.length > 0
              ? ['Schema embeds cannot contain authored content. Use ::Schema{ref="schema:Name"}.']
              : []),
            ...((island.name === "Tab" && parent !== "Tabs") ||
            (island.name === "Step" && parent !== "Steps")
              ? [
                  `${island.name} must be a direct child of ${island.name === "Tab" ? "Tabs" : "Steps"}.`,
                ]
              : []),
            ...(island.name === "Tabs" && insideTabs ? ["Nested Tabs are not supported."] : []),
            ...((island.name === "Tabs" || island.name === "Steps") &&
            (children.length !== island.blocks.length ||
              children.length < (island.name === "Tabs" ? 2 : 1) ||
              Array.some(children, (child) => {
                return child.name !== expectedChild
              }))
              ? [
                  `${island.name} requires ${island.name === "Tabs" ? "at least two Tab" : "one or more Step"} containers and no other direct content.`,
                ]
              : []),
            ...(island.name === "Tabs" && Array.dedupe(titles).length !== titles.length
              ? ["Tab titles must be unique within Tabs."]
              : []),
            ...walk(island.blocks, island.name, insideTabs || island.name === "Tabs"),
          ]
        }),
        Match.tag("List", (list) => {
          return Array.flatMap(list.items, (item) => {
            return walk(item.blocks, "", insideTabs)
          })
        }),
        Match.tag("Blockquote", (quote) => {
          return walk(quote.blocks, "", insideTabs)
        }),
        Match.tag("Heading", () => {
          return insideTabs
            ? [
                "Place headings outside Tabs so every heading remains reachable through static navigation.",
              ]
            : []
        }),
        Match.orElse(() => {
          return []
        }),
      )
    })
  }

  const problems = walk(document.blocks)

  if (problems.length > 0) {
    return yield* new InvalidContentComponent({ source, detail: Array.join(problems, "\n") })
  }
})

export const contentIslands = (
  blocks: ReadonlyArray<Markdown.Block>,
): ReadonlyArray<Markdown.Island> => {
  return Array.flatMap(blocks, (block) => {
    return Match.value(block).pipe(
      Match.tag("Island", (island) => {
        return [island, ...contentIslands(island.blocks)]
      }),
      Match.tag("List", (list) => {
        return Array.flatMap(list.items, (item) => {
          return contentIslands(item.blocks)
        })
      }),
      Match.tag("Blockquote", (quote) => {
        return contentIslands(quote.blocks)
      }),
      Match.orElse(() => {
        return []
      }),
    )
  })
}
