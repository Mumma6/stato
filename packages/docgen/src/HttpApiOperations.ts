import { Array, Option, Order, Record } from "effect"
import type { OpenApi } from "effect/http-api"
import { HttpApiReferenceError } from "./HttpApiDefinition.js"

const methods = ["get", "put", "post", "delete", "options", "head", "patch", "trace"] as const

export const httpApiOperations = (spec: OpenApi.OpenAPISpec, source: string) => {
  const operations: ReadonlyArray<{
    readonly method: string
    readonly path: string
    readonly operation: OpenApi.OpenAPISpecOperation
  }> = Array.flatMap(
    Array.sort(
      Record.toEntries(spec.paths),
      Order.mapInput(Order.String, ([path]: readonly [string, OpenApi.OpenAPISpecPathItem]) => {
        return path
      }),
    ),
    ([path, item]: readonly [string, OpenApi.OpenAPISpecPathItem]) => {
      if (item.$ref) {
        throw new HttpApiReferenceError({
          source,
          cause: "Path-item references are not supported by this reading projection.",
        })
      }

      const additional: Readonly<Record<string, OpenApi.OpenAPISpecOperation | undefined>> =
        item["x-oai-additionalOperations"] ?? {}

      return [
        ...Array.getSomes(
          Array.map(methods, (method) => {
            return Option.map(Option.fromUndefinedOr(item[method]), (operation) => {
              return {
                method: method.toUpperCase(),
                path,
                operation,
              }
            })
          }),
        ),
        ...Array.getSomes(
          Array.map(Record.toEntries(additional), ([method, operation]) => {
            return Option.map(Option.fromUndefinedOr(operation), (operation) => {
              return {
                method,
                path,
                operation,
              }
            })
          }),
        ),
      ]
    },
  )

  return operations
}
