import { Array, Schema } from "effect"
import { normalize } from "./CloseMatches.js"
import { isExactSearchTerm, searchTerms, symbolText } from "./query.js"
import { SearchEntry } from "./SearchIndex.js"

export const searchDirectory = "_stato-search"
export const searchFormat = 1

const BuildId = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/u))
const Index = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
const Hints = Schema.Record(Schema.String, Schema.Array(Index))

export const SearchPartition = Schema.Struct({
  package: Schema.optionalKey(Schema.String),
  section: Schema.optionalKey(Schema.String),
})
export type SearchPartition = typeof SearchPartition.Type

export const SearchEdition = Schema.Struct({
  package: Schema.String,
  release: Schema.String,
  locale: Schema.String,
})
export type SearchEdition = typeof SearchEdition.Type

export const SearchFilters = Schema.Struct({
  package: Schema.optional(Schema.String),
  section: Schema.optional(Schema.String),
  release: Schema.optional(Schema.String),
  locale: Schema.optional(Schema.String),
  wider: Schema.optional(Schema.String),
})
export type SearchFilters = typeof SearchFilters.Type

export const SearchManifest = Schema.Struct({
  format: Schema.Literal(searchFormat),
  build: BuildId,
  scopes: Schema.Array(Schema.String),
  partitions: Schema.optionalKey(Schema.Array(SearchPartition)),
  hints: Hints,
  exact: Hints,
})

export const SearchShard = Schema.Struct({
  format: Schema.Literal(searchFormat),
  build: BuildId,
  index: Index,
  entries: Schema.Array(SearchEntry),
})

export const SearchArtifact = Schema.Struct({
  directory: Schema.String.check(
    Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*_stato-search\/v1\/[a-f0-9]{64}\/$/u),
  ),
  build: BuildId,
})
export type SearchArtifact = typeof SearchArtifact.Type

export const ComposedSearchCatalog = Schema.Struct({
  format: Schema.Literal("stato-editions"),
  version: Schema.Literal(1),
  editions: Schema.Array(
    Schema.Struct({
      ...SearchEdition.fields,
      base: Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)+$/u)),
      search: Schema.optionalKey(SearchArtifact),
    }),
  ),
})

export const SearchDirectoryEntry = Schema.Struct({
  title: Schema.String,
  url: Schema.String,
  description: Schema.String,
})

export const shardFilename = (index: number) => {
  return `shard-${index}.json`
}

const grams = (text: string) => {
  return text.length < 3
    ? []
    : Array.makeBy(text.length - 2, (index) => {
        return text.slice(index, index + 3)
      })
}

const exactKeys = (text: string) => {
  const tokens = text.match(/[\p{L}\p{M}\p{N}_$]+(?:\.[\p{L}\p{M}\p{N}_$]+)*/gu) ?? []

  return Array.flatMap(tokens, (token) => {
    const parts = token.split(".")

    const keys: Array<string> = []

    for (const [position, part] of parts.entries()) {
      if (/^[0-9]+$/u.test(part)) {
        keys.push(part)
      }

      let name = part
      for (const following of parts.slice(position + 1, position + 129)) {
        name += `.${following}`

        if (name.length > 256) {
          break
        }

        keys.push(name)
      }
    }

    return keys
  })
}

type WritableHints = Map<string, Set<number>>

const add = (hints: WritableHints, key: string, index: number) => {
  const existing = hints.get(key)

  if (existing === undefined) {
    hints.set(key, new Set([index]))
  } else {
    existing.add(index)
  }
}

const limited = (hints: WritableHints, size: number) => {
  return Object.fromEntries(
    Array.flatMap(Array.fromIterable(hints), ([key, scopes]) => {
      return scopes.size === size ? [] : [[key, Array.fromIterable(scopes)] as const]
    }),
  )
}

/** Missing hints make selection broader. Exact and typo ranking still use the same matcher. */
export const searchHintsFor = (shards: ReadonlyArray<ReadonlyArray<SearchEntry>>) => {
  const hints: WritableHints = new Map()
  const exact: WritableHints = new Map()

  for (const [index, entries] of shards.entries()) {
    for (const entry of entries) {
      const fields = [
        entry.title,
        entry.description,
        entry.text,
        ...(entry.symbols ?? []),
        ...Array.flatMap(entry.headings, (heading) => {
          return [
            heading.title,
            heading.text ?? "",
            ...Array.flatMap(heading.declarations ?? [], ({ name, detail }) => {
              return [name, detail]
            }),
          ]
        }),
      ]

      for (const field of fields) {
        const original = normalize(field)
        const symbol = symbolText(field)

        for (const text of original === symbol ? [original] : [original, symbol]) {
          for (const gram of grams(text)) {
            add(hints, gram, index)
          }
          for (const key of exactKeys(text)) {
            add(exact, key, index)
          }
        }
      }
    }
  }

  return { hints: limited(hints, shards.length), exact: limited(exact, shards.length) }
}

export const selectSearchShards = (manifest: typeof SearchManifest.Type, query: string) => {
  const all = Array.map(manifest.scopes, (_, index) => {
    return index
  })
  const mentions = (hints: typeof Hints.Type, key: string) => {
    return Object.hasOwn(hints, key) ? hints[key] : undefined
  }

  return Array.reduce(searchTerms(query), all, (indexed, term) => {
    const keys = [
      isExactSearchTerm(term) ? mentions(manifest.exact, term) : undefined,
      ...Array.map(grams(term), (gram) => {
        return mentions(manifest.hints, gram)
      }),
    ]

    return Array.reduce(keys, indexed, (remaining, possible) => {
      return possible === undefined
        ? remaining
        : remaining.filter((index) => {
            return possible.includes(index)
          })
    })
  })
}
