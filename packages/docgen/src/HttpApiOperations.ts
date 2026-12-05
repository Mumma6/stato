import { Array, Option, Order, Predicate, Record } from "effect"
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

      const project = (method: string, operation: OpenApi.OpenAPISpecOperation) => {
        const local = operation.parameters ?? []
        const inherited = item.parameters ?? []

        if (
          Array.some([...inherited, ...local], (parameter) => {
            return Predicate.hasProperty(parameter, "$ref")
          })
        ) {
          throw new HttpApiReferenceError({
            source,
            cause: `Parameter references on ${method} ${path} are not supported by this reading projection.`,
          })
        }

        return {
          method,
          path,
          operation: {
            ...operation,
            security: operation.security ?? spec.security,
            parameters: [
              ...Array.filter(inherited, (parameter) => {
                return !Array.some(local, (override) => {
                  return override.name === parameter.name && override.in === parameter.in
                })
              }),
              ...local,
            ],
          },
        }
      }

      return [
        ...Array.getSomes(
          Array.map(methods, (method) => {
            return Option.map(Option.fromUndefinedOr(item[method]), (operation) => {
              return project(method.toUpperCase(), operation)
            })
          }),
        ),
        ...Array.getSomes(
          Array.map(Record.toEntries(additional), ([method, operation]) => {
            return Option.map(Option.fromUndefinedOr(operation), (operation) => {
              return project(method, operation)
            })
          }),
        ),
      ]
    },
  )

  return operations
}
