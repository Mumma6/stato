import type { Document } from "@stato/core"
import { englishEnhancementMessages, englishReferenceMessages } from "@stato/core"
import { codeLineAnnotations, type EmbeddedSchema } from "@stato/ui"
import { Array, HashMap, Option, Result } from "effect"
import type { Markdown } from "effect/ui/html"
import type { BlockContent, List, PhrasingContent } from "mdast"
import { code, destination, line, link, text } from "./nodes.js"
import { schemaBlocks } from "./references.js"

export const authoredBlocks = (
  document: Document,
  body: Markdown.Document,
  embeddings: ReadonlyArray<EmbeddedSchema>,
  labels = englishReferenceMessages,
  enhancements = englishEnhancementMessages,
) => {
  const inlines = (nodes: ReadonlyArray<Markdown.Inline>): PhrasingContent[] => {
    return nodes.flatMap((node) => {
      return node._tag === "InlineIsland" ? inlines(node.content) : [inline(node)]
    })
  }
  const inline = (node: Exclude<Markdown.Inline, Markdown.InlineIsland>): PhrasingContent => {
    switch (node._tag) {
      case "Text":
        return text(node.value)
      case "InlineCode":
        return { type: "inlineCode", value: node.value }
      case "HardBreak":
        return { type: "break" }
      case "Strong":
        return { type: "strong", children: inlines(node.content) }
      case "Emphasis":
        return { type: "emphasis", children: inlines(node.content) }
      case "Strikethrough":
        return { type: "delete", children: inlines(node.content) }
      case "Link":
        return {
          type: "link",
          url: destination(document, node.url),
          title: Option.getOrNull(node.title),
          children: inlines(node.content),
        }
      case "Image":
        return {
          type: "image",
          url: destination(document, node.url, true),
          alt: node.alt,
          title: Option.getOrNull(node.title),
        }
    }
  }

  const blocks = (nodes: ReadonlyArray<Markdown.Block>): BlockContent[] => {
    return nodes.flatMap((node): BlockContent[] => {
      switch (node._tag) {
        case "Paragraph":
          return [{ type: "paragraph", children: inlines(node.content) }]
        case "Heading":
          return [{ type: "heading", depth: node.level, children: inlines(node.content) }]
        case "CodeBlock": {
          const annotations = codeLineAnnotations(node)

          if (Result.isFailure(annotations) || HashMap.isEmpty(annotations.success)) {
            return [code(node.value, Option.getOrUndefined(node.language))]
          }

          const value = Array.map(
            node.value.replace(/(?:\r\n|\r|\n)$/u, "").split(/\r\n|\r|\n/u),
            (line, index) => {
              const marker = Option.getOrElse(HashMap.get(annotations.success, index), () => {
                return " "
              })

              return `${marker} ${line}`
            },
          ).join("\n")

          return [code(value, "diff")]
        }
        case "ThematicBreak":
          return [{ type: "thematicBreak" }]
        case "Blockquote":
          return [{ type: "blockquote", children: blocks(node.blocks) }]
        case "List":
          return [
            {
              type: "list",
              ordered: node.isOrdered,
              start: Option.getOrNull(node.startNumber),
              children: node.items.map((item) => {
                return {
                  type: "listItem",
                  checked: Option.getOrNull(item.checked),
                  children: blocks(item.blocks),
                }
              }),
            },
          ]
        case "Table":
          return [
            {
              type: "table",
              align: node.alignments.map((align) => {
                return ({ Left: "left", Right: "right", Center: "center", None: null } as const)[
                  align
                ]
              }),
              children: [node.headerRow, ...node.bodyRows].map((row) => {
                return {
                  type: "tableRow",
                  children: row.cells.map((cell) => {
                    return { type: "tableCell", children: inlines(cell.content) }
                  }),
                }
              }),
            },
          ]
        case "Island":
          return island(node)
        default: {
          const unexpected: never = node
          throw new Error(`Unsupported Markdown block: ${unexpected}`)
        }
      }
    })
  }

  const label = (value: string) => {
    return line({ type: "strong", children: [text(value)] })
  }

  const fileTree = (node: Markdown.Island): List => {
    return {
      type: "list",
      ordered: false,
      children: Array.flatMap(node.blocks, (child) => {
        if (child._tag !== "Island") {
          return []
        }

        const name = child.attributes.name ?? ""
        const directory = child.name === "TreeDirectory"

        return [
          {
            type: "listItem",
            children: [
              line({ type: "inlineCode", value: directory ? `${name}/` : name }),
              ...(directory && child.blocks.length > 0 ? [fileTree(child)] : []),
            ],
          },
        ]
      }),
    }
  }

  const island = (node: Markdown.Island): BlockContent[] => {
    const attributes = node.attributes
    switch (node.name) {
      case "Schema": {
        const embedded = embeddings.find((entry) => {
          return entry.identity === attributes.ref
        })
        if (!embedded) {
          throw new Error(`Missing compiled Schema embed: ${attributes.ref}`)
        }
        return [
          line(
            link(
              embedded.document.metadata.title,
              destination(document, `@ref/${embedded.identity}`),
            ),
          ),
          ...schemaBlocks(embedded.reference, embedded.document, true, false, labels),
        ]
      }
      case "Card":
        return [
          line(link(attributes.title ?? "", destination(document, attributes.href ?? ""))),
          ...blocks(node.blocks),
        ]
      case "Callout":
        return [
          {
            type: "blockquote",
            children: [
              label(
                attributes.title ??
                  (attributes.tone === "tip"
                    ? enhancements.calloutTip
                    : attributes.tone === "warning"
                      ? enhancements.calloutWarning
                      : enhancements.calloutNote),
              ),
              ...blocks(node.blocks),
            ],
          },
        ]
      case "FileTree":
        return [label(attributes.label ?? enhancements.fileTree), fileTree(node)]
      case "Steps":
        return [
          {
            type: "list",
            ordered: true,
            children: node.blocks.map((child) => {
              return { type: "listItem", children: blocks([child]) }
            }),
          },
        ]
      case "Tab":
      case "Step":
        return [label(attributes.title ?? node.name), ...blocks(node.blocks)]
      case "Tabs":
        return [...(attributes.label ? [label(attributes.label)] : []), ...blocks(node.blocks)]
      case "ProjectComponent":
        return blocks(node.blocks)
      default:
        throw new Error(`Unsupported compiled Markdown component: ${node.name}`)
    }
  }

  return blocks(body.blocks)
}
