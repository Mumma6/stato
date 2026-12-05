import { Array, type HashMap, Predicate, Record } from "effect"
import type { OpenApi } from "effect/http-api"

import { wireReading } from "./HttpApiWireReading.js"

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

export const describeWireSchema = (schema: unknown, anchors: HashMap.HashMap<string, string>) => {
  const reading = wireReading(schema, anchors)
  return reading ? { schema: json(schema), reading } : { schema: json(schema) }
}

export const media = (
  content: OpenApi.OpenApiSpecContent,
  anchors: HashMap.HashMap<string, string>,
) => {
  return Array.map(Record.toEntries(content), ([contentType, value]) => {
    const reading = Object.keys(value).length === 1 ? wireReading(value.schema, anchors) : undefined
    return { contentType, schema: json(value), ...(reading ? { reading } : {}) }
  })
}
