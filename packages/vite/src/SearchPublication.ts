import { createHash } from "node:crypto"
import { type DocumentIndex, type EditionOptions, navigationSectionFor } from "@stato/core"
import {
  createSearchIndex,
  type SearchArtifact,
  type SearchPartition,
  searchDirectory,
  searchFormat,
  searchHintsFor,
  shardFilename,
} from "@stato/search"
import { Array, HashMap, Option, Order } from "effect"

export const publishSearch = (index: DocumentIndex, base: string, edition?: EditionOptions) => {
  const entries = createSearchIndex(index, base)
  const scoped = Array.map(entries, (entry) => {
    const document = Option.getOrThrow(HashMap.get(index.byId, entry.id))
    const path = document.route.split("/")
    const section = navigationSectionFor(index, document.route)
    const owner = document.mount?.package ?? edition?.package
    const scope = section?.id ?? (path.length > 3 ? (path[1] ?? "") : "")
    const filter: SearchPartition = {
      ...(owner === undefined ? {} : { package: owner }),
      ...(section === undefined ? {} : { section: section.id }),
    }

    return { entry, scope, filter }
  })
  const groups = Array.groupBy(scoped, ({ scope, filter }) => {
    return JSON.stringify([scope, filter])
  })
  const partitions = Array.flatMap(Array.sort(Object.keys(groups), Order.String), (key: string) => {
    return Array.map(Array.chunksOf(groups[key] ?? [], 256), (group) => {
      return {
        scope: group[0].scope,
        filter: group[0].filter,
        entries: Array.map(group, ({ entry }) => {
          return entry
        }),
      }
    })
  })
  const scopes = Array.map(partitions, ({ scope }) => {
    return scope
  })
  const filters = Array.map(partitions, ({ filter }) => {
    return filter
  })
  const shards = Array.map(partitions, ({ entries }) => {
    return entries
  })
  const { hints, exact } = searchHintsFor(shards)
  const build = createHash("sha256")
    .update(JSON.stringify([searchFormat, scopes, filters, hints, exact, shards]))
    .digest("hex")
  const directory = `${searchDirectory}/v${searchFormat}/${build}/`
  const artifact: SearchArtifact = { directory: `${base}${directory}`, build }
  const resource = (file: string, content: unknown) => {
    return {
      fileName: `${directory}${file}`,
      contentType: "application/json; charset=utf-8",
      content: JSON.stringify(content),
    }
  }

  return {
    artifact,
    filters: Array.dedupeWith(filters, (left, right) => {
      return left.package === right.package && left.section === right.section
    }),
    directory: Array.map(entries, ({ title, url, description }) => {
      return { title, url, description }
    }),
    resources: [
      resource("manifest.json", {
        format: searchFormat,
        build,
        scopes,
        partitions: filters,
        hints,
        exact,
      }),
      ...Array.map(shards, (entries, index) => {
        return resource(shardFilename(index), { format: searchFormat, build, index, entries })
      }),
    ],
  }
}
