import { resolve } from "node:path"
import { type DocumentIndex, type EditionOptions, guideIdentity } from "@stato/core"
import { Array, Effect, HashMap, Option, Order } from "effect"
import { ContentError } from "./ContentError.js"
import { editionCatalog, openEdition } from "./EditionDirectory.js"
import { canonicalUrl } from "./Metadata.js"

export type LanguageAlternate = { readonly locale: string; readonly href: string }
type AlternateRow = LanguageAlternate & { readonly identity: string }

/** Project real guide destinations from the same indexed artifacts accepted by composition. */
export const editionAlternates = Effect.fn("stato.editionAlternates")(function* (
  root: string,
  directories: ReadonlyArray<string>,
  index: DocumentIndex,
  origin: string | undefined,
  base: string,
  current: EditionOptions | undefined,
) {
  const fail = (detail: string) => {
    return new ContentError({ source: root, detail: `editionAlternates: ${detail}` })
  }

  if (current === undefined || origin === undefined) {
    return yield* fail("Configure edition and site.url before adding alternate editions.")
  }

  const editions = yield* Effect.forEach(directories, (directory) => {
    return openEdition(resolve(root, directory))
  })
  yield* editionCatalog(
    Array.map(editions, ({ entry }) => {
      return entry
    }),
    base,
    root,
  )

  const currentGuideRoutes = HashMap.fromIterable(
    Array.flatMap(index.documents, (document) => {
      const identity = guideIdentity(document)

      return identity === undefined || document.metadata.draft
        ? []
        : [[identity, document.route] as const]
    }),
  )
  const groups = yield* Effect.forEach(editions, (edition) => {
    if (
      !("inventory" in edition) ||
      edition.entry.package !== current.package ||
      edition.entry.release !== current.release
    ) {
      return Effect.fail(
        fail("All alternate artifacts must be indexed editions of the same package and release."),
      )
    }

    const entries = Array.filter(edition.inventory.pages, (page) => {
      return page.identity.startsWith("guide:")
    })

    if (
      edition.entry.locale === current.locale &&
      (edition.entry.base !== base ||
        entries.length !== HashMap.size(currentGuideRoutes) ||
        entries.some(({ identity, route }) => {
          return Option.getOrUndefined(HashMap.get(currentGuideRoutes, identity)) !== route
        }))
    ) {
      return Effect.fail(
        fail("The current guide keys and routes have changed. Rebuild the discovery artifacts."),
      )
    }

    return Effect.succeed(
      Array.map(entries, ({ identity, route }) => {
        return {
          identity,
          locale: edition.entry.locale,
          href: canonicalUrl(origin, edition.entry.base, route),
        }
      }),
    )
  })

  const hasSelf = editions.some(({ entry }) => {
    return entry.locale === current.locale && entry.base === base
  })

  if (!hasSelf) {
    return yield* fail(
      "Include the discovery artifact for this edition in the same list as its alternate editions.",
    )
  }

  return Array.groupBy(
    Array.sort(
      Array.flatten(groups),
      Order.mapInput(Order.String, ({ locale }: AlternateRow) => {
        return locale
      }),
    ),
    ({ identity }) => {
      return identity
    },
  )
})
