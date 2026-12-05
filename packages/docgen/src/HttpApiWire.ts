import { Array, Predicate, Record } from "effect"
import type { OpenApi } from "effect/http-api"

export const json = (value: unknown): string => {
  return JSON.stringify(value, null, 2) ?? "null"
}

export const componentRefs = (value: unknown): ReadonlyArray<string> => {
  if (globalThis.Array.isArray(value)) {
    return Array.dedupe(Array.flatMap(value, componentRefs))
  }

  if (!Predicate.isReadonlyObject(value)) {
    return []
  }

  const ref = value.$ref

  return Array.dedupe([
    ...(Predicate.isString(ref) && ref.startsWith("#/components/schemas/")
      ? [ref.slice("#/components/schemas/".length).replace(/~1/g, "/").replace(/~0/g, "~")]
      : []),
    ...Array.flatMap(Record.values(value), componentRefs),
  ])
}

export const media = (content: OpenApi.OpenApiSpecContent) => {
  return Array.map(Record.toEntries(content), ([contentType, value]) => {
    return {
      contentType,
      schema: json(value),
    }
  })
}
