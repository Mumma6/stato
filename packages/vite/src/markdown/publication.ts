import type { Document, DocumentIndex } from "@stato/core"
import type { PageBody } from "@stato/ui"
import { HashMap, HashSet, Match, Option } from "effect"
import type { List, RootContent } from "mdast"
import { gfmToMarkdown } from "mdast-util-gfm"
import { toMarkdown } from "mdast-util-to-markdown"
import { authoredBlocks } from "./authored.js"
import { heading, line, link, paragraph, text } from "./nodes.js"
import { httpBlocks, rpcBlocks, schemaBlocks } from "./references.js"

const options = { extensions: [gfmToMarkdown()], fences: true }
const serialize = (children: RootContent[]) => {
  const markdown = toMarkdown({ type: "root", children }, options)
  // File hosts often serve text/markdown without a charset. A UTF-8 signature preserves
  // non-ASCII text even when the browser would otherwise guess a legacy encoding.
  return /[^\p{ASCII}]/u.test(markdown) ? `\uFEFF${markdown}` : markdown
}

export const pageMarkdown = (document: Document, body: PageBody) => {
  const content = Match.value(body).pipe(
    Match.tagsExhaustive({
      MarkdownBody: (body) => {
        return authoredBlocks(document, body.document, body.embeddings ?? [])
      },
      SchemaReferenceBody: (body) => {
        return schemaBlocks(body.reference, document)
      },
      HttpApiBody: (body) => {
        return httpBlocks(body.content, document)
      },
      RpcBody: (body) => {
        return rpcBlocks(body.content, document)
      },
    }),
  )
  return serialize([
    heading(1, document.metadata.title),
    ...(document.metadata.description ? [paragraph(document.metadata.description)] : []),
    ...content,
  ])
}

/** A development preview can contain links and embeds that would fail a published build. */
export const unpublishedMarkdown = (index: DocumentIndex) => {
  const hidden = new Set<string>()
  const pending = index.documents
    .filter((document) => {
      return document.metadata.draft
    })
    .map((document) => {
      return document.id
    })
  for (const id of pending) {
    if (hidden.has(id)) {
      continue
    }
    hidden.add(id)
    const incoming = Option.getOrUndefined(HashMap.get(index.incomingLinks, id))
    for (const source of incoming ?? []) {
      pending.push(source)
    }
  }
  return hidden
}

export const discoveryIndex = (
  title: string,
  documents: ReadonlyArray<Document>,
  base: string,
  origin?: string,
) => {
  const list: List = {
    type: "list",
    children: documents.map((document) => {
      const path = `${base}${document.route.slice(1)}index.md`
      const url = origin ? new URL(path, origin).href : path
      return {
        type: "listItem",
        children: [
          line(
            link(document.metadata.title, url),
            ...(document.metadata.description ? [text(` — ${document.metadata.description}`)] : []),
          ),
        ],
      }
    }),
  }
  return serialize([heading(1, title), heading(2, "Documentation"), list])
}

/** Check portable file/directory conflicts in both directions. */
export const conflictingPublicationFile = (
  generated: ReadonlyArray<string>,
  assets: ReadonlyArray<string>,
) => {
  const paths = HashSet.fromIterable(
    generated.map((file) => {
      return file.toLowerCase()
    }),
  )
  const parents = HashSet.fromIterable(
    generated.flatMap((file) => {
      const parts = file.toLowerCase().split("/")
      return parts.slice(1).map((_, index) => {
        return parts.slice(0, index + 1).join("/")
      })
    }),
  )
  return assets.find((file) => {
    const parts = file.toLowerCase().split("/")
    return (
      HashSet.has(parents, file.toLowerCase()) ||
      parts.some((_, index) => {
        return HashSet.has(paths, parts.slice(0, index + 1).join("/"))
      })
    )
  })
}
