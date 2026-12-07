import { Array, Context, Data, Effect, Layer, Order, Schema } from "effect"
import { SearchResult, searchDocuments } from "./query.js"
import type { SearchEntry } from "./SearchIndex.js"
import {
  ComposedSearchCatalog,
  type SearchArtifact,
  type SearchEdition,
  type SearchFilters,
  SearchManifest,
  type SearchPartition,
  SearchShard,
  selectSearchShards,
  shardFilename,
} from "./StaticSearch.js"

export class SearchArtifactError extends Data.TaggedError("SearchArtifactError")<{
  readonly source: string
}> {}

export interface SearchTarget {
  readonly artifact: SearchArtifact
  readonly edition?: SearchEdition | undefined
}

export interface SearchResponse {
  readonly unavailable: boolean
  readonly results: ReadonlyArray<SearchResult>
}

const matchesEdition = (edition: SearchEdition | undefined, filters: SearchFilters) => {
  return (
    (filters.release === undefined || edition?.release === filters.release) &&
    (filters.locale === undefined || edition?.locale === filters.locale)
  )
}

const matchesPartition = (partition: SearchPartition | undefined, filters: SearchFilters) => {
  return (
    (filters.package === undefined || partition?.package === filters.package) &&
    (filters.section === undefined || partition?.section === filters.section)
  )
}

export class SearchArtifactReader extends Context.Service<
  SearchArtifactReader,
  {
    readonly query: (
      target: SearchTarget,
      query: string,
      filters: SearchFilters,
    ) => Effect.Effect<SearchResponse, SearchArtifactError>
  }
>()("@stato/search/SearchArtifactReader") {
  static layer(readJson: (source: string) => Effect.Effect<unknown, SearchArtifactError>) {
    return Layer.sync(SearchArtifactReader, () => {
      const manifests = new Map<string, typeof SearchManifest.Type>()
      const shards = new Map<string, ReadonlyArray<SearchEntry>>()

      const readManifest = Effect.fn("SearchArtifactReader.manifest")(function* (
        artifact: SearchArtifact,
      ) {
        const source = `${artifact.directory}manifest.json`
        const cached = manifests.get(source)

        if (cached !== undefined) {
          return cached
        }

        const manifest = yield* Schema.decodeUnknownEffect(SearchManifest)(
          yield* readJson(source),
        ).pipe(
          Effect.mapError(() => {
            return new SearchArtifactError({ source })
          }),
        )

        if (manifest.build !== artifact.build) {
          return yield* new SearchArtifactError({ source })
        }

        manifests.set(source, manifest)

        return manifest
      })

      const readShard = Effect.fn("SearchArtifactReader.shard")(function* (
        artifact: SearchArtifact,
        index: number,
      ) {
        const source = `${artifact.directory}${shardFilename(index)}`
        const cached = shards.get(source)

        if (cached !== undefined) {
          return cached
        }

        const shard = yield* Schema.decodeUnknownEffect(SearchShard)(yield* readJson(source)).pipe(
          Effect.mapError(() => {
            return new SearchArtifactError({ source })
          }),
        )

        if (shard.build !== artifact.build || shard.index !== index) {
          return yield* new SearchArtifactError({ source })
        }

        shards.set(source, shard.entries)

        return shard.entries
      })

      const catalogUrl = "/stato-editions.json"
      let catalog: typeof ComposedSearchCatalog.Type | undefined
      const readCatalog = Effect.fn("SearchArtifactReader.catalog")(function* () {
        if (catalog === undefined) {
          catalog = yield* Schema.decodeUnknownEffect(ComposedSearchCatalog)(
            yield* readJson(catalogUrl),
          ).pipe(
            Effect.mapError(() => {
              return new SearchArtifactError({ source: catalogUrl })
            }),
          )
        }

        return catalog
      })

      const scopedQuery = Effect.fn("SearchArtifactReader.scopedQuery")(function* (
        target: SearchTarget,
        query: string,
        filters: SearchFilters,
      ) {
        const manifest = yield* readManifest(target.artifact)
        const partitions = manifest.partitions
        const available = Array.flatMap(manifest.scopes, (_, index) => {
          return matchesPartition(partitions?.[index], filters) ? [index] : []
        })

        if (available.length === 0) {
          return { unavailable: true, results: [] } satisfies SearchResponse
        }

        const selected = selectSearchShards(manifest, query).filter((index) => {
          return available.includes(index)
        })
        const run = Effect.fn("SearchArtifactReader.rank")(function* (
          indexes: ReadonlyArray<number>,
        ) {
          const entries = yield* Effect.forEach(
            indexes,
            (index) => {
              return readShard(target.artifact, index)
            },
            { concurrency: 6 },
          )
          const results = searchDocuments(Array.flatten(entries), query)
          const scopes = new Map(
            Array.flatMap(indexes, (index, position) => {
              const partition = partitions?.[index]

              return Array.map(entries[position] ?? [], ({ url }) => {
                return [url, partition] as const
              })
            }),
          )

          return Array.map(results, (result) => {
            const partition = scopes.get(result.url.split("#")[0] ?? result.url)
            const labels = [
              partition?.package ?? target.edition?.package,
              partition?.section,
              target.edition?.release,
              target.edition?.locale,
            ].filter(Boolean)
            const scope = labels.join(" · ")

            return scope === "" ? result : new SearchResult({ ...result, scope })
          })
        })
        const first = yield* run(selected)

        if (
          selected.length === available.length ||
          first.some(({ matchedTerm }) => {
            return matchedTerm === undefined
          })
        ) {
          return { unavailable: false, results: first } satisfies SearchResponse
        }

        return { unavailable: false, results: yield* run(available) } satisfies SearchResponse
      })

      return SearchArtifactReader.of({
        query: Effect.fn("SearchArtifactReader.query")(function* (target, query, filters) {
          if (filters.wider !== "1") {
            return matchesEdition(target.edition, filters)
              ? yield* scopedQuery(target, query, filters)
              : { unavailable: true, results: [] }
          }

          const composed = yield* readCatalog()
          const targets = Array.flatMap(composed.editions, ({ search, base, ...edition }) => {
            return search !== undefined &&
              search.directory === `${base}_stato-search/v1/${search.build}/` &&
              matchesEdition(edition, filters)
              ? [{ artifact: search, edition }]
              : []
          })
          const matches = yield* Effect.forEach(
            targets,
            (edition) => {
              return scopedQuery(edition, query, filters)
            },
            { concurrency: 3 },
          )
          const results = Array.flatMap(matches, ({ results }) => {
            return results
          })
          const exact = results.filter(({ matchedTerm }) => {
            return matchedTerm === undefined
          })
          const ranked = Array.sort(
            exact.length === 0 ? results : exact,
            Order.make((left: SearchResult, right: SearchResult) => {
              return Order.Number(
                right.score - left.score || left.url.localeCompare(right.url, "en"),
                0,
              )
            }),
          )

          return {
            unavailable: matches.every(({ unavailable }) => {
              return unavailable
            }),
            results: ranked.slice(0, 30),
          }
        }),
      })
    })
  }
}
