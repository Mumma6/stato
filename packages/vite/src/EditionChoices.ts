import { editionDeclarationTarget, type UrlInventory } from "@stato/core"
import {
  type DeclarationKey,
  type DeclarationRecord,
  declarationRowKey,
} from "@stato/core/declaration-catalog"
import { Array, HashMap, Option, Order } from "effect"
import type { OpenEdition } from "./EditionDirectory.js"
import { editionLanguageChoices } from "./EditionLanguages.js"
import { editionPageAnchor, stableEditionPage } from "./EditionPageLink.js"
import { escapeMarkup } from "./Metadata.js"

type Page = UrlInventory["pages"][number]

const scope = ({
  package: owner,
  locale,
}: {
  readonly package: string
  readonly locale: string
}) => {
  return JSON.stringify([owner, locale])
}

const indexEdition = (edition: OpenEdition) => {
  const pages = "inventory" in edition ? edition.inventory.pages : []
  const records = "catalog" in edition ? edition.catalog.records : []
  const canonical = HashMap.fromIterable(
    Array.map(pages, (page) => {
      return [page.identity, page] as const
    }),
  )
  const routes = HashMap.fromIterable(
    Array.map(pages, (page) => {
      return [page.route, page] as const
    }),
  )
  const declarations = HashMap.fromIterable(
    Array.map(records, (record) => {
      return [declarationRowKey(record.key), record.citation] as const
    }),
  )
  const fields = Array.groupBy(
    Array.filter(records, ({ key }) => {
      return key.path.length > 0
    }),
    ({ citation }) => {
      return citation.route
    },
  )

  return { entry: edition.entry, pages, canonical, routes, declarations, fields }
}

type IndexedEdition = ReturnType<typeof indexEdition>

const address = (edition: IndexedEdition, page: Page) => {
  return `${edition.entry.base}${page.route.slice(1)}`
}

const matchingParent = (source: IndexedEdition, page: Page, destination: IndexedEdition) => {
  const segments = page.route.split("/").slice(1, -1)

  return Option.getOrUndefined(
    Array.findFirst(
      Array.makeBy(segments.length, (index) => {
        const prefix = segments.slice(0, segments.length - index - 1).join("/")
        return prefix === "" ? "/" : `/${prefix}/`
      }),
      (route) => {
        return HashMap.get(source.routes, route).pipe(
          Option.flatMap(({ identity }) => {
            return HashMap.get(destination.canonical, identity)
          }),
        )
      },
    ),
  )
}

const link = (href: string, label: string) => {
  return `<a href="${escapeMarkup(href)}">${escapeMarkup(label)}</a>`
}

const lifecycle = (edition: IndexedEdition, defaultBase: string) => {
  const selected = edition.entry.base === defaultBase ? " · Default" : ""

  return `${escapeMarkup(edition.entry.release)} · ${edition.entry.lifecycle}${selected}`
}

const fieldSelection = (key: DeclarationKey, edition: IndexedEdition, page: Page | undefined) => {
  const target = editionDeclarationTarget(
    key,
    (candidate) => {
      return Option.getOrUndefined(HashMap.get(edition.declarations, declarationRowKey(candidate)))
    },
    page === undefined ? undefined : { route: address(edition, page) },
    { route: edition.entry.landing },
  )
  const { route, fragment } = target.citation
  const destination =
    fragment === undefined ? route : `${route}#${encodeURIComponent(fragment.toWellFormed())}`
  if (target.kind === "exact") {
    return link(destination, "Open exact declaration")
  }
  if (target.kind === "parent") {
    return link(destination, "Declaration unavailable · open its parent")
  }

  return link(destination, "Equivalent declaration unavailable · open edition home")
}

export const renderEditionChoices = (opened: ReadonlyArray<OpenEdition>, defaultBase: string) => {
  const indexed = Array.map(
    Array.sort(
      opened,
      Order.mapInput(Order.String, (edition: OpenEdition) => {
        return edition.entry.base.toLowerCase()
      }),
    ),
    indexEdition,
  )
  const renderLanguages = editionLanguageChoices(indexed)
  const byScope = Array.groupBy(indexed, ({ entry }) => {
    return scope(entry)
  })
  const topics = Array.groupBy(
    Array.flatMap(indexed, (edition) => {
      return Array.flatMap(edition.pages, (page) => {
        return stableEditionPage(page.identity) ? [{ edition, page }] : []
      })
    }),
    ({ edition, page }) => {
      return editionPageAnchor(edition.entry, page.identity)
    },
  )
  const chooser = Array.map(Object.entries(topics), ([anchor, entries]) => {
    const representative = entries[0]
    const { entry } = representative.edition
    const { identity, title } = representative.page
    const matching = byScope[scope(entry)] ?? []
    const versions = Array.map(matching, (edition) => {
      const page = Option.getOrUndefined(HashMap.get(edition.canonical, identity))
      const label = lifecycle(edition, defaultBase)
      const parent =
        page === undefined
          ? matchingParent(representative.edition, representative.page, edition)
          : undefined
      const selection =
        page !== undefined
          ? link(address(edition, page), "Open matching page")
          : parent !== undefined
            ? link(address(edition, parent), "Equivalent page unavailable · open its parent")
            : link(edition.entry.landing, "Equivalent page unavailable · open edition home")
      const aliases =
        page === undefined
          ? []
          : Array.map(page.aliases, (alias) => {
              return `${edition.entry.base}${alias.slice(1)}`
            })
      const old =
        aliases.length === 0
          ? ""
          : ` <small>Earlier addresses: ${Array.map(aliases, (alias) => {
              return link(alias, alias)
            }).join(", ")}</small>`

      return { edition, page, label, content: `<li>${label} · ${selection}${old}</li>` }
    })
    const knownFields = Array.dedupeWith(
      Array.flatMap(entries, ({ edition, page }): ReadonlyArray<DeclarationRecord> => {
        return edition.fields[address(edition, page)] ?? []
      }),
      (left: DeclarationRecord, right: DeclarationRecord) => {
        return declarationRowKey(left.key) === declarationRowKey(right.key)
      },
    )
    const fields = Array.map(knownFields, ({ key }) => {
      const title = Array.map(key.path, ({ key }) => {
        return key
      }).join(" › ")
      const choices = Array.map(versions, ({ edition, page, label }) => {
        return `<li>${label} · ${fieldSelection(key, edition, page)}</li>`
      })

      return `<details><summary>${escapeMarkup(title)}</summary><ul>${choices.join("")}</ul></details>`
    })

    return `<section aria-labelledby="${anchor}"><h2 id="${anchor}">${escapeMarkup(title)}</h2><p>${escapeMarkup(entry.package)} · ${escapeMarkup(entry.locale)}</p><ul>${versions
      .map(({ content }) => {
        return content
      })
      .join("")}</ul>${Array.map(entries, ({ edition, page }) => {
      return renderLanguages(edition, page)
    }).join("")}${fields.join("")}</section>`
  })

  return chooser.length === 0 ? "" : `<h2>Pages and declarations</h2>${chooser.join("")}`
}
