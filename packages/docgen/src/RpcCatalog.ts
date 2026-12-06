import { Array, Predicate, Result, Schema } from "effect"
import type { OpenRpc } from "effect/rpc"
import { json } from "./HttpApiWire.js"

const rootIdentifiers = (schema: unknown): ReadonlyArray<string> => {
  if (!Predicate.isReadonlyObject(schema)) {
    return []
  }

  if (typeof schema.$ref === "string" && schema.$ref.startsWith("#/$defs/")) {
    return [schema.$ref.slice("#/$defs/".length).replaceAll("~1", "/").replaceAll("~0", "~")]
  }

  return Array.flatMap([schema.anyOf, schema.oneOf], (variants) => {
    return globalThis.Array.isArray(variants) ? Array.flatMap(variants, rootIdentifiers) : []
  })
}

export const rpcSchemaIdentifiers = (schema: Schema.Constraint) => {
  const annot = Schema.resolveAnnotations(schema)?.identifier
  const projected = Result.try(() => {
    return rootIdentifiers(Schema.toJsonSchemaDocument(schema).schema)
  })

  return Array.dedupe([
    ...(typeof annot === "string" ? [annot] : []),
    ...(Result.isSuccess(projected) ? projected.success : []),
  ])
}

type Role = "rpc-payload" | "rpc-result" | "rpc-stream-item" | "rpc-error"

export const rpcWireSlot = (method: OpenRpc.OpenRPCMethod, role: Role, path: string) => {
  const stream = method["x-effect-stream"]

  switch (role) {
    case "rpc-payload": {
      return method["x-effect-params-schema"] === undefined
        ? { pointer: `${path}/params`, wire: json(method.params) }
        : {
            pointer: `${path}/x-effect-params-schema`,
            wire: json(method["x-effect-params-schema"]),
          }
    }
    case "rpc-result": {
      return { pointer: `${path}/result`, wire: json(method.result) }
    }
    case "rpc-stream-item": {
      return stream === undefined
        ? {}
        : { pointer: `${path}/x-effect-stream/itemSchema`, wire: json(stream.itemSchema) }
    }
    case "rpc-error": {
      return stream === undefined
        ? {}
        : { pointer: `${path}/x-effect-stream/errorSchema`, wire: json(stream.errorSchema) }
    }
  }
}
