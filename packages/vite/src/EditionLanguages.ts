import type { UrlInventory } from "@stato/core"
import { Array, HashMap, Option, Order } from "effect"
import type { EditionEntry } from "./EditionDirectory.js"
import { escapeMarkup } from "./Metadata.js"

type Page = UrlInventory["pages"][number]

type LanguageEdition = {
  readonly entry: EditionEntry
  readonly canonical: HashMap.HashMap<string, Page>
}

const link = (href: string, label: string, locale: string) => {
  return `<a href="${escapeMarkup(href)}" lang="${escapeMarkup(locale)}">${escapeMarkup(label)}</a>`
}

const address = (edition: LanguageEdition, page: Page) => {
  return `${edition.entry.base}${page.route.slice(1)}`
}

const languageScope = (owner: string, release: string, locale: string) => {
  return JSON.stringify([owner, release, locale])
}

/** Use the exact source described by the translator within the same package and release. */
export const editionLanguageChoices = (editions: ReadonlyArray<LanguageEdition>) => {
  const byPackage = Array.groupBy(editions, ({ entry }) => {
    return entry.package
  })
  const exact = HashMap.fromIterable(
    Array.map(editions, (edition) => {
      const entry = edition.entry

      return [languageScope(entry.package, entry.release, entry.locale), edition] as const
    }),
  )

  const findEdition = (owner: string, release: string, locale: string) => {
    return Option.getOrUndefined(HashMap.get(exact, languageScope(owner, release, locale)))
  }

  return (current: LanguageEdition, page: Page) => {
    if (!page.identity.startsWith("guide:")) {
      return ""
    }

    const { package: owner, release, locale: currentLocale } = current.entry
    const locales = Array.sort(
      Array.dedupe(
        Array.map(byPackage[owner] ?? [], ({ entry }) => {
          return entry.locale
        }),
      ),
      Order.String,
    )
    const alternatives = Array.filter(locales, (locale) => {
      return locale !== currentLocale
    })

    if (alternatives.length === 0) {
      return ""
    }

    const fallback = link(
      address(current, page),
      `Continue in ${currentLocale} · same release`,
      currentLocale,
    )
    const choices = Array.map(alternatives, (locale) => {
      const target = findEdition(owner, release, locale)
      const translated =
        target && Option.getOrUndefined(HashMap.get(target.canonical, page.identity))
      const label = escapeMarkup(locale)

      if (target === undefined) {
        return `<li data-language-state="edition-unavailable">${label} · Edition unavailable for this release · ${fallback}</li>`
      }

      if (translated === undefined) {
        return `<li data-language-state="missing">${label} · Translation unavailable · ${fallback}</li>`
      }

      const source =
        translated.translatedFromLocale === undefined
          ? undefined
          : findEdition(owner, release, translated.translatedFromLocale)
      const sourcePage =
        source && Option.getOrUndefined(HashMap.get(source.canonical, page.identity))
      const stale =
        sourcePage?.sourceRevision !== undefined &&
        translated.translatedFromRevision !== undefined &&
        sourcePage.sourceRevision !== translated.translatedFromRevision

      return `<li data-language-state="${stale ? "stale" : "translated"}">${label} · ${stale ? "Translation reviewed against an earlier or different source revision · " : ""}${link(address(target, translated), translated.title, locale)}</li>`
    })

    return `<div data-translation-release="${escapeMarkup(release)}"><h3>Languages for ${escapeMarkup(release)}</h3><ul>${choices.join("")}</ul></div>`
  }
}
