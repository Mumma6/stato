import type { Document } from "@stato/core"
import type {
  BlockContent,
  Code,
  Heading,
  Link,
  List,
  Paragraph,
  PhrasingContent,
  Text,
} from "mdast"

export const text = (value: string): Text => {
  return { type: "text", value }
}

export const paragraph = (value: string): Paragraph => {
  return { type: "paragraph", children: [text(value)] }
}

export const heading = (depth: Heading["depth"], value: string): Heading => {
  return { type: "heading", depth, children: [text(value)] }
}

export const code = (value: string, lang?: string): Code => {
  return { type: "code", value, ...(lang ? { lang } : {}) }
}

export const link = (label: string, url: string): Link => {
  return { type: "link", url, children: [text(label)] }
}

export const line = (...children: PhrasingContent[]): Paragraph => {
  return { type: "paragraph", children }
}

export const bullets = (items: ReadonlyArray<string>): BlockContent[] => {
  if (!items.length) {
    return []
  }
  const list: List = {
    type: "list",
    children: items.map((item) => {
      return { type: "listItem", children: [paragraph(item)] }
    }),
  }
  return [list]
}

/** Keep fragments on canonical HTML, where the validated anchor is guaranteed to exist. */
export const destination = (document: Document, target: string, image = false) => {
  const resolved = document.links.find((item) => {
    return item.target === target && item.image === image
  })
  const href = resolved?.href ?? target
  if (resolved?.documentId && !href.includes("#")) {
    return href.replace(/\/(?=\?|$)/, "/index.md")
  }
  return href
}
