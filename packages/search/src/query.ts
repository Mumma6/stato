import { Array, Option, Order, Schema } from "effect"
import { closeMatchFor, correctableWord, normalize } from "./CloseMatches.js"
import type { SearchEntry } from "./SearchIndex.js"

export class SearchResult extends Schema.Class<SearchResult>("SearchResult")({
  title: Schema.String,
  url: Schema.String,
  excerpt: Schema.String,
  score: Schema.Number,
  matchedTerm: Schema.optionalKey(Schema.String),
}) {}

const symbolText = (value: string) => {
  return normalize(value)
    .replace(/<[^<>]*>(?=\s*(?:\(|$))/gu, "")
    .replace(/\(\s*\)/gu, "")
}

const matchingDeclaration = (entry: SearchEntry, terms: ReadonlyArray<string>) => {
  const phrase = terms.join(" ")
  const declarations = [
    ...(entry.symbols ?? []).map((name) => {
      return { name, detail: entry.description, url: entry.url }
    }),
    ...entry.headings.flatMap((heading) => {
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

/** Bounded all-term matching with title and heading boosts, without HTML snippets. */
export const searchDocuments = (
  entries: ReadonlyArray<SearchEntry>,
  query: string,
  limit = 30,
): ReadonlyArray<SearchResult> => {
  const terms = Array.take(
    Array.dedupe(Array.filter(symbolText(query.slice(0, 256)).trim().split(/\s+/), Boolean)),
    8,
  )

  if (terms.length === 0 || limit <= 0) {
    return []
  }

  const exact = Array.flatMap(entries, (entry) => {
    const title = symbolText(entry.title)

    const description = normalize(entry.description)

    const text = normalize(entry.text)

    const headings = Array.map(entry.headings, (heading) => {
      return normalize(heading.title)
    })

    const declaration = matchingDeclaration(entry, terms)

    if (
      !Array.every(terms, (term) => {
        return (
          (declaration !== undefined && symbolText(declaration.name).includes(term)) ||
          title.includes(term) ||
          description.includes(term) ||
          text.includes(term) ||
          Array.some(headings, (heading) => {
            return heading.includes(term)
          })
        )
      })
    ) {
      return []
    }

    const score = Array.reduce(terms, 0, (total, term) => {
      return (
        total +
        (title.includes(term) ? 80 : 0) +
        (description.includes(term) ? 20 : 0) +
        (Array.some(headings, (heading) => {
          return heading.includes(term)
        })
          ? 40
          : 0) +
        (text.includes(term) ? 1 : 0)
      )
    })

    const heading = Option.getOrUndefined(
      Array.findFirst(entry.headings, (heading) => {
        return Array.every(terms, (term) => {
          return normalize(heading.title).includes(term)
        })
      }),
    )

    const firstTerm = terms[0] ?? ""

    const offset = Math.max(0, text.indexOf(firstTerm) - 60)

    const excerpt =
      entry.description ||
      `${offset > 0 ? "…" : ""}${entry.text.slice(offset, offset + 220).replace(/\s+/g, " ")}${entry.text.length > offset + 220 ? "…" : ""}`

    return [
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

  return Array.take(
    Array.sort(
      results,
      Order.make((left: SearchResult, right: SearchResult) => {
        return Order.Number(right.score - left.score || left.url.localeCompare(right.url, "en"), 0)
      }),
    ),
    Math.max(0, Math.min(100, limit)),
  )
}
