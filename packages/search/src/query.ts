import { Array, Option, Order, Schema } from "effect"
import { closeMatchFor, correctableWord, normalize } from "./CloseMatches.js"
import type { SearchEntry } from "./SearchIndex.js"

export class SearchResult extends Schema.Class<SearchResult>("SearchResult")({
  title: Schema.String,
  url: Schema.String,
  excerpt: Schema.String,
  score: Schema.Number,
  matchedTerm: Schema.optionalKey(Schema.String),
  scope: Schema.optionalKey(Schema.String),
}) {}

export const symbolText = (value: string) => {
  return normalize(value)
    .replace(/<[^<>]*>(?=\s*(?:\(|$))/gu, "")
    .replace(/\(\s*\)/gu, "")
}

const exactToken = /^(?:[0-9]+|[$\p{L}_][$\p{L}\p{N}_]*(?:\.[$\p{L}_][$\p{L}\p{N}_]*)+)$/u

export const isExactSearchTerm = (term: string) => {
  return exactToken.test(term)
}

const searchTerm = (term: string) => {
  if (!isExactSearchTerm(term)) {
    return (value: string) => {
      return value.includes(term)
    }
  }

  const escaped = term.replace(/[.$]/gu, "\\$&")
  const standalone = new RegExp(
    `(?:^|[^\\p{L}\\p{M}\\p{N}_$])${escaped}(?![\\p{L}\\p{M}\\p{N}_$])`,
    "u",
  )

  return (value: string) => {
    return standalone.test(value)
  }
}

const excerptFor = (text: string, normalized: string, term: string) => {
  const offset = Math.max(0, normalized.indexOf(term) - 60)

  return `${offset > 0 ? "…" : ""}${text.slice(offset, offset + 220).replace(/\s+/gu, " ")}${text.length > offset + 220 ? "…" : ""}`
}

const matchingDeclaration = (entry: SearchEntry, terms: ReadonlyArray<string>) => {
  const phrase = terms.join(" ")
  const declarations = [
    ...(entry.symbols ?? []).map((name) => {
      return { name, detail: entry.description, url: entry.url }
    }),
    ...entry.headings.flatMap((heading) => {
      if (heading.text !== undefined) {
        return []
      }

      return (heading.declarations ?? []).map((declaration) => {
        return {
          ...declaration,
          url:
            declaration.id === undefined
              ? heading.url
              : `${entry.url}#${encodeURIComponent(declaration.id)}`,
        }
      })
    }),
  ]

  interface DeclarationMatch {
    readonly name: string
    readonly detail: string
    readonly url: string
    readonly boost: number
  }

  const initial: DeclarationMatch | undefined = undefined

  return Array.reduce<(typeof declarations)[number], DeclarationMatch | undefined>(
    declarations,
    initial,
    (best, declaration) => {
      const name = symbolText(declaration.name)
      const exact = terms.includes(name) || phrase === name
      const leaf = name.slice(name.lastIndexOf(".") + 1)

      if (!exact && !terms.includes(leaf)) {
        return best
      }

      const boost = exact ? 160 : 130

      return best === undefined || boost > best.boost ? { ...declaration, boost } : best
    },
  )
}

const sectionResults = (
  entry: SearchEntry,
  terms: ReadonlyArray<string>,
  matchers: ReadonlyArray<(value: string) => boolean>,
) => {
  const phrase = terms.join(" ")
  const results = new Map<string, SearchResult>()
  const put = (candidate: SearchResult) => {
    const current = results.get(candidate.url)

    if (current === undefined || candidate.score > current.score) {
      results.set(candidate.url, candidate)
    }
  }

  for (const heading of entry.headings) {
    if (heading.text === undefined) {
      continue
    }

    const title = normalize(heading.title)
    const text = normalize(heading.text)
    const context = `${title} ${text}`
    const titleScore = Array.reduce(matchers, 0, (total, matches) => {
      return total + (matches(title) ? 40 : 1)
    })

    if (
      Array.every(matchers, (matches) => {
        return matches(context)
      })
    ) {
      put(
        new SearchResult({
          title: `${entry.title} › ${heading.title}`,
          url: heading.url,
          excerpt: excerptFor(heading.text, text, terms[0] ?? ""),
          score: titleScore + 5,
        }),
      )
    }

    for (const declaration of heading.declarations ?? []) {
      const name = symbolText(declaration.name)
      const leaf = name.slice(name.lastIndexOf(".") + 1)
      const boost = terms.includes(name) || phrase === name ? 160 : terms.includes(leaf) ? 130 : 0
      const detail = normalize(declaration.detail)

      if (
        boost === 0 ||
        !Array.every(matchers, (matches) => {
          return (
            matches(name) || matches(detail) || matches(context) || matches(symbolText(entry.title))
          )
        })
      ) {
        continue
      }

      put(
        new SearchResult({
          title: `${entry.title} › ${declaration.name}`,
          url:
            declaration.id === undefined
              ? heading.url
              : `${entry.url}#${encodeURIComponent(declaration.id)}`,
          excerpt: declaration.detail.slice(0, 220),
          score: titleScore + boost,
        }),
      )
    }
  }

  return Array.fromIterable(results.values())
}

export const searchTerms = (query: string) => {
  return Array.take(
    Array.dedupe(Array.filter(symbolText(query.slice(0, 256)).trim().split(/\s+/), Boolean)),
    8,
  )
}

/** Bounded all-term matching with title and heading boosts, without HTML snippets. */
export const searchDocuments = (
  entries: ReadonlyArray<SearchEntry>,
  query: string,
  limit = 30,
): ReadonlyArray<SearchResult> => {
  const terms = searchTerms(query)

  if (terms.length === 0 || limit <= 0) {
    return []
  }

  const matchers = Array.map(terms, searchTerm)
  const exact = Array.flatMap(entries, (entry) => {
    const title = symbolText(entry.title)

    const description = normalize(entry.description)

    const text = normalize(entry.text)

    const headings = Array.map(entry.headings, (heading) => {
      return normalize(heading.title)
    })

    const declaration = matchingDeclaration(entry, terms)

    const localHits = sectionResults(entry, terms, matchers)

    if (localHits.length > 0 && declaration?.url !== entry.url && title !== terms.join(" ")) {
      return localHits
    }

    if (
      !Array.every(matchers, (matches) => {
        return (
          (declaration !== undefined && matches(symbolText(declaration.name))) ||
          matches(title) ||
          matches(description) ||
          matches(text) ||
          Array.some(headings, (heading) => {
            return matches(heading)
          })
        )
      })
    ) {
      return []
    }

    const score = Array.reduce(matchers, 0, (total, matches) => {
      return (
        total +
        (matches(title) ? 80 : 0) +
        (matches(description) ? 20 : 0) +
        (Array.some(headings, (heading) => {
          return matches(heading)
        })
          ? 40
          : 0) +
        (matches(text) ? 1 : 0)
      )
    })

    const heading = Option.getOrUndefined(
      Array.findFirst(entry.headings, (heading) => {
        return (
          heading.text === undefined &&
          Array.every(matchers, (matches) => {
            return matches(normalize(heading.title))
          })
        )
      }),
    )

    const firstTerm = terms[0] ?? ""

    const excerpt = entry.description || excerptFor(entry.text, text, firstTerm)

    return [
      ...localHits,
      new SearchResult({
        title: declaration ? `${entry.title} › ${declaration.name}` : entry.title,
        url:
          declaration?.url ?? (title.includes(firstTerm) ? entry.url : (heading?.url ?? entry.url)),
        excerpt: declaration?.detail.slice(0, 220) || excerpt,
        score: score + (declaration?.boost ?? 0) + (title === terms.join(" ") ? 100 : 0),
      }),
    ]
  })
  const results =
    exact.length > 0 || !terms.some(correctableWord)
      ? exact
      : Array.flatMap(entries, (entry) => {
          const match = closeMatchFor(entry, terms)
          return match ? [new SearchResult(match)] : []
        })

  const ranked = Array.sort(
    results,
    Order.make((left: SearchResult, right: SearchResult) => {
      return Order.Number(right.score - left.score || left.url.localeCompare(right.url, "en"), 0)
    }),
  )

  const seen = new Set<string>()

  return Array.take(
    Array.filter(ranked, ({ url }) => {
      if (seen.has(url)) {
        return false
      }

      seen.add(url)

      return true
    }),
    Math.max(0, Math.min(100, limit)),
  )
}
