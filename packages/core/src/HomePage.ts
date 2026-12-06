import { Array, HashMap, Option } from "effect"
import type { Document } from "./Document.js"
import type { DocumentIndex } from "./DocumentIndex.js"
import { navigationPlacements } from "./Navigation.js"

/** A published root wins; otherwise use reading order, then any published page. */
export const homePageFor = (index: DocumentIndex): Option.Option<Document> => {
  return HashMap.get(index.byRoute, "/").pipe(
    Option.orElse(() => {
      return Array.findFirst(navigationPlacements(index.navigation), (entry) => {
        return entry.route !== undefined
      }).pipe(
        Option.flatMap((entry) => {
          return entry.route === undefined
            ? Option.none<Document>()
            : HashMap.get(index.byRoute, entry.route)
        }),
      )
    }),
    Option.orElse(() => {
      return Array.head(index.documents)
    }),
  )
}
