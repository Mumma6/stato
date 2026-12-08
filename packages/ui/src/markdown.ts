import { allocateHeadings } from "@stato/core"
import { Array, Match, pipe } from "effect"
import type { Markdown } from "effect/ui/html"

interface Facts {
  readonly headings: ReadonlyArray<{
    readonly text: string
    readonly level: number
    readonly start: number
  }>
  readonly links: ReadonlyArray<{ readonly target: string; readonly image: boolean }>
  readonly text: string
}

const textFacts = (text: string): Facts => {
  return { headings: [], links: [], text }
}

const combine = (parts: ReadonlyArray<Facts>, separator: string): Facts => {
  const [, headings] = Array.mapAccum(parts, 0, (offset, part) => {
    return [
      offset + part.text.length + separator.length,
      Array.map(part.headings, (heading) => {
        return { ...heading, start: heading.start + offset }
      }),
    ] as const
  })

  return {
    headings: Array.flatten(headings),
    links: Array.flatMap(parts, (part) => {
      return part.links
    }),
    text: pipe(
      parts,
      Array.map((part) => {
        return part.text
      }),
      Array.join(separator),
    ),
  }
}

const inlines = (nodes: ReadonlyArray<Markdown.Inline>): Facts => {
  return combine(
    Array.map(nodes, (node) => {
      return Match.value(node).pipe(
        Match.tagsExhaustive({
          Text: (node) => {
            return textFacts(node.value)
          },
          InlineCode: (node) => {
            return textFacts(node.value)
          },
          HardBreak: () => {
            return textFacts(" ")
          },
          Image: (node): Facts => {
            return {
              ...textFacts(node.alt),
              links: [{ target: node.url, image: true }],
            }
          },
          Link: (node): Facts => {
            const content = inlines(node.content)

            return { ...content, links: [{ target: node.url, image: false }, ...content.links] }
          },
          Emphasis: (node) => {
            return inlines(node.content)
          },
          Strong: (node) => {
            return inlines(node.content)
          },
          InlineIsland: (node) => {
            return inlines(node.content)
          },
          Strikethrough: (node) => {
            return inlines(node.content)
          },
        }),
      )
    }),
    "",
  )
}

const blocks = (nodes: ReadonlyArray<Markdown.Block>): Facts => {
  return combine(
    Array.map(nodes, (node) => {
      return Match.value(node).pipe(
        Match.tagsExhaustive({
          Heading: (node): Facts => {
            const content = inlines(node.content)

            return { ...content, headings: [{ text: content.text, level: node.level, start: 0 }] }
          },
          Paragraph: (node) => {
            return inlines(node.content)
          },
          CodeBlock: (node) => {
            return textFacts(node.value)
          },
          List: (node) => {
            return combine(
              Array.map(node.items, (item) => {
                return blocks(item.blocks)
              }),
              "\n",
            )
          },
          Blockquote: (node) => {
            return blocks(node.blocks)
          },
          Island: (node) => {
            const content = blocks(node.blocks)

            const label =
              node.name === "TreeFile" || node.name === "TreeDirectory"
                ? node.attributes.name
                : node.attributes.title

            const prefix = `${label ?? ""} `

            return {
              ...content,
              headings: Array.map(content.headings, (heading) => {
                return { ...heading, start: heading.start + prefix.length }
              }),
              text: prefix + content.text,
              links: [
                ...content.links,
                ...(node.name === "Card" && node.attributes.href !== undefined
                  ? [{ target: node.attributes.href, image: false }]
                  : []),
                ...(node.name === "Schema" && node.attributes.ref !== undefined
                  ? [
                      {
                        target: `@ref/${node.attributes.ref}`,
                        image: false,
                        usage: "schema-embed" as const,
                      },
                    ]
                  : []),
              ],
            }
          },
          Table: (node) => {
            return combine(
              Array.flatMap([node.headerRow, ...node.bodyRows], (row) => {
                return Array.map(row.cells, (cell) => {
                  return inlines(cell.content)
                })
              }),
              "\n",
            )
          },
          ThematicBreak: () => {
            return textFacts("")
          },
        }),
      )
    }),
    "\n",
  )
}

/** Extract portable facts through exhaustive matching of the upstream vocabulary. */
export const markdownFacts = (
  body: Markdown.Document,
  pins?: ReadonlyArray<string | undefined>,
  reserved?: ReadonlyArray<string>,
) => {
  const facts = blocks(body.blocks)

  const headings = allocateHeadings(
    Array.map(facts.headings, ({ text, level }) => {
      return { text, level }
    }),
    pins,
    reserved,
  )

  return {
    ...facts,
    headings: Array.map(headings, (heading, index) => {
      const start = (facts.headings[index]?.start ?? 0) + heading.text.length
      const end = facts.headings[index + 1]?.start ?? facts.text.length

      return { ...heading, searchText: facts.text.slice(start, end).trim() }
    }),
  }
}

/** Retain upstream node identity when associating allocated anchors with the rendered body. */
export const headingNodes = (
  nodes: ReadonlyArray<Markdown.Block>,
): ReadonlyArray<Markdown.Heading> => {
  return Array.flatMap(nodes, (node) => {
    return Match.value(node).pipe(
      Match.tagsExhaustive({
        Heading: (node) => {
          return [node]
        },
        Paragraph: () => {
          return []
        },
        CodeBlock: () => {
          return []
        },
        ThematicBreak: () => {
          return []
        },
        Table: () => {
          return []
        },
        List: (node) => {
          return Array.flatMap(node.items, (item) => {
            return headingNodes(item.blocks)
          })
        },
        Blockquote: (node) => {
          return headingNodes(node.blocks)
        },
        Island: (node) => {
          return headingNodes(node.blocks)
        },
      }),
    )
  })
}
