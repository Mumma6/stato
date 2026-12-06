import { Array, HashMap, HashSet, Option, Schema } from "effect"
import type { Document } from "./Document.js"
import type { DocumentIndex } from "./DocumentIndex.js"
import { navigationPlacements } from "./Navigation.js"

export class RelatedDocument extends Schema.Class<RelatedDocument>("RelatedDocument")({
  title: Schema.String,
  route: Schema.String,
  description: Schema.optionalKey(Schema.String),
  draft: Schema.Boolean,
}) {}

/** Only validated document links contribute edges; presentation links never feed back into the graph. */
export const incomingLinksFor = (
  documents: ReadonlyArray<Document>,
): HashMap.HashMap<string, ReadonlyArray<string>> => {
  return Array.reduce(
    documents,
    HashMap.empty<string, ReadonlyArray<string>>(),
    (incoming, source) => {
      const destinations = Array.dedupe(
        Array.flatMap(source.links, (link) => {
          return link.image || link.documentId === undefined || link.documentId === source.id
            ? []
            : [link.documentId]
        }),
      )

      return Array.reduce(destinations, incoming, (incoming, destination) => {
        const sources = Option.getOrElse(HashMap.get(incoming, destination), () => {
          return []
        })

        return HashMap.set(incoming, destination, [...sources, source.id])
      })
    },
  )
}

/** Follow published reading order, independent of source kind, link spelling or deployment base. */
export const linkedFromFor = (
  index: DocumentIndex,
  route: string,
): ReadonlyArray<RelatedDocument> => {
  const sources = HashMap.get(index.byRoute, route).pipe(
    Option.flatMap((document) => {
      return HashMap.get(index.incomingLinks, document.id)
    }),
    Option.getOrElse(() => {
      return []
    }),
    HashSet.fromIterable,
  )

  if (HashSet.size(sources) === 0) {
    return []
  }

  const selectedIds = Array.flatMap(navigationPlacements(index.navigation), (entry) => {
    return entry.route === undefined
      ? []
      : HashMap.get(index.byRoute, entry.route).pipe(
          Option.map((document) => {
            return document.id
          }),
          Option.toArray,
        )
  })
  const readingIds = Array.dedupe([
    ...selectedIds,
    ...Array.map(index.documents, (document) => {
      return document.id
    }),
  ])

  return Array.flatMap(readingIds, (identity) => {
    return HashMap.get(index.byId, identity).pipe(
      Option.filter((document) => {
        return HashSet.has(sources, document.id)
      }),
      Option.map((document) => {
        return new RelatedDocument({
          title: document.metadata.title,
          route: document.route,
          draft: document.metadata.draft ?? false,
          ...(document.metadata.description === undefined
            ? {}
            : { description: document.metadata.description }),
        })
      }),
      Option.toArray,
    )
  })
}
