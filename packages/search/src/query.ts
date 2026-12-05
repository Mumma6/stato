import { Array, Option, Order, Schema } from "effect"
import type { SearchEntry } from "./SearchIndex.js"

export class SearchResult extends Schema.Class<SearchResult>("SearchResult")({
  title: Schema.String,
  url: Schema.String,
  excerpt: Schema.String,
  score: Schema.Number,
}) {}

const normalize = (text: string): string => {
  return text.normalize("NFKC").toLocaleLowerCase("en")
}

/** Bounded all-term matching with title and heading boosts, without HTML snippets. */
export const searchDocuments = (
  entries: ReadonlyArray<SearchEntry>,
  query: string,
  limit = 30,
): ReadonlyArray<SearchResult> => {
  const terms = Array.take(
    Array.dedupe(Array.filter(normalize(query.slice(0, 256)).split(/\s+/), Boolean)),
    8,
  )

  if (terms.length === 0) {
    return []
  }

  return Array.take(
    Array.sort(
      Array.flatMap(entries, (entry) => {
        const title = normalize(entry.title)

        const description = normalize(entry.description)

        const text = normalize(entry.text)

        const headings = Array.map(entry.headings, (heading) => {
          return normalize(heading.title)
        })

        if (
          !Array.every(terms, (term) => {
            return (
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
            title: entry.title,
            url: title.includes(firstTerm) ? entry.url : (heading?.url ?? entry.url),
            excerpt,
            score,
          }),
        ]
      }),
      Order.make((left: SearchResult, right: SearchResult) => {
        return Order.Number(right.score - left.score || left.url.localeCompare(right.url, "en"), 0)
      }),
    ),
    Math.max(0, Math.min(100, limit)),
  )
}
