import {
  type DeclarationUses,
  type Document,
  type DocumentIndex,
  declarationCoverageNote,
  type EditionOptions,
  editionDescriptorFilename,
  englishEnhancementMessages,
  englishReferenceMessages,
  inventoryFilename,
  type StatoConfig,
} from "@stato/core"

import type { SearchArtifact } from "@stato/search"
import type { PageBody } from "@stato/ui"
import { Array, HashMap, HashSet, Match, Option } from "effect"
import type { List, RootContent } from "mdast"
import { gfmToMarkdown } from "mdast-util-gfm"
import { toMarkdown } from "mdast-util-to-markdown"
import type { publishDeclarationDiscovery } from "../DeclarationDiscovery.js"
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

export const pageMarkdown = (
  document: Document,
  body: PageBody,
  afterArticle?: StatoConfig["site"]["afterArticle"],
  declarationUses?: DeclarationUses,
  editionLink?: { readonly label: string; readonly href: string },
  labels = englishReferenceMessages,
  enhancements = englishEnhancementMessages,
) => {
  const content = Match.value(body).pipe(
    Match.tagsExhaustive({
      MarkdownBody: (body) => {
        return authoredBlocks(document, body.document, body.embeddings ?? [], labels, enhancements)
      },
      SchemaReferenceBody: (body) => {
        return schemaBlocks(body.reference, document, false, false, labels)
      },
      HttpApiBody: (body) => {
        return httpBlocks(body.content, document, labels)
      },
      RpcBody: (body) => {
        return rpcBlocks(body.content, document, labels)
      },
    }),
  )
  const sources = document.referenceSources

  return serialize([
    heading(1, document.metadata.title),
    ...(document.metadata.description ? [paragraph(document.metadata.description)] : []),
    ...(sources
      ? [
          line(
            text(`${labels.definition}: `),
            link(sources.definition.label, sources.definition.url),
          ),
          line(
            text(`${labels.selectedIn}: `),
            link(sources.selection.label, sources.selection.url),
          ),
        ]
      : []),
    ...content,
    ...(editionLink === undefined ? [] : [line(link(editionLink.label, editionLink.href))]),
    ...(declarationUses === undefined
      ? []
      : [
          heading(2, labels.usedBy),
          paragraph(declarationCoverageNote(declarationUses.unresolved)),
          ...Array.flatMap(
            declarationUses.groups,
            ({ label, links }): ReadonlyArray<RootContent> => {
              return [
                heading(3, label),
                {
                  type: "list",
                  children: Array.map(links, ({ href, label }) => {
                    return { type: "listItem", children: [line(link(label, href))] }
                  }),
                },
              ]
            },
          ),
        ]),
    ...(afterArticle === undefined || document.metadata.layout === "landing"
      ? []
      : [line(link(afterArticle.label, afterArticle.url))]),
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
  entryPoints: DocumentIndex["entryPoints"] = [],
  release?: StatoConfig["site"]["release"],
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
  const entries = Array.filter(entryPoints, (entry) => {
    return Array.some(documents, (document) => {
      return document.route === entry.route
    })
  })
  const startingPoints: List = {
    type: "list",
    children: Array.map(entries, (entry) => {
      const path = `${base}${entry.route.slice(1)}index.md`
      const url = origin ? new URL(path, origin).href : path

      return { type: "listItem", children: [line(link(entry.title, url))] }
    }),
  }

  return serialize([
    heading(1, title),
    ...(release === undefined
      ? []
      : [
          paragraph(
            release.channel === "release"
              ? `${release.package} v${release.version}`
              : "Main branch preview",
          ),
        ]),
    ...(entries.length === 0 ? [] : [heading(2, "Start here"), startingPoints]),
    heading(2, "Documentation"),
    list,
  ])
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

export const siteInformation = (
  index: DocumentIndex,
  site: StatoConfig["site"],
  base: string,
  markdown: boolean,
  declarationCatalog?: string,
  declarationDiscovery?: NonNullable<ReturnType<typeof publishDeclarationDiscovery>>["descriptor"],
  edition?: EditionOptions,
  search?: SearchArtifact,
) => {
  return {
    version: 1,
    title: site.title,
    release: site.release,
    base,
    urlInventory: `${base}${inventoryFilename}`,
    ...(markdown ? { markdownIndex: `${base}llms.txt` } : {}),
    ...(declarationCatalog === undefined
      ? {}
      : { declarationCatalog: `${base}${declarationCatalog}` }),
    ...(declarationDiscovery === undefined ? {} : { declarationDiscovery }),
    ...(search === undefined ? {} : { search }),
    ...(edition === undefined
      ? {}
      : { edition, editionDescriptor: `${base}${editionDescriptorFilename}` }),
    entryPoints: Array.flatMap(index.entryPoints, ({ title, route }) => {
      const document = Option.getOrUndefined(HashMap.get(index.byRoute, route))

      if (document === undefined || document.metadata.draft) {
        return []
      }

      const url = `${base}${route.slice(1)}`

      return [{ title, url, ...(markdown ? { markdown: `${url}index.md` } : {}) }]
    }),
  }
}
