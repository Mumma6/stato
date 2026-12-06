import { codeBlocks } from "@stato/ui"
import { Array, HashMap, Option } from "effect"
import type { Markdown } from "effect/ui/html"
import type { RenderablePage } from "./render.js"

export interface CodeSourceEvidence {
  readonly source: string
  readonly sha256?: string
  readonly region?: { readonly name: string; readonly startLine: number; readonly endLine: number }
  readonly reference?: string
  readonly verified?: boolean
}

export interface GuideCodeExample extends Partial<CodeSourceEvidence> {
  readonly documentId: string
  readonly fence: number
}

export const codeExampleEvidence = (
  pages: ReadonlyArray<RenderablePage>,
  sources: HashMap.HashMap<Markdown.CodeBlock, CodeSourceEvidence> = HashMap.empty(),
): ReadonlyArray<GuideCodeExample> => {
  return Array.flatMap(pages, ({ document, body }) => {
    return body._tag === "MarkdownBody" && document.guideKey !== undefined
      ? Array.map(codeBlocks(body.document.blocks), (block, index) => {
          return {
            documentId: document.id,
            fence: index + 1,
            ...Option.getOrUndefined(HashMap.get(sources, block)),
          }
        })
      : []
  })
}
