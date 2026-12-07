import { Effect, Schema } from "effect"
import { HttpApi, OpenApi } from "effect/http-api"
import { openApiOrigin } from "./HttpApiCatalog.js"
import { HttpApiDefinition, HttpApiReferenceError } from "./HttpApiDefinition.js"
import { readHttpApi } from "./HttpApiReading.js"
import type { SchemaDefinition } from "./SchemaDefinition.js"

export { compareHttpWire, type HttpWireFinding } from "@stato/core/contract-impact"
export { HttpApiDefinition, HttpApiReferenceError } from "./HttpApiDefinition.js"

/** Official OpenAPI conversion owns wire schemas, status codes, security and exclusions. */
export const generateHttpApiReference = Effect.fn("stato.generateHttpApiReference")(function* (
  source: string,
  input: unknown,
  schemas: ReadonlyArray<SchemaDefinition> = [],
  includeCatalog = false,
) {
  const definition = yield* Schema.decodeUnknownEffect(HttpApiDefinition)(input).pipe(
    Effect.mapError((cause) => {
      return new HttpApiReferenceError({ source, cause })
    }),
  )

  const provenance = `${source}#${definition.name}`

  return yield* Effect.try({
    try: () => {
      // Selections accept Effect's erased Constraint; the official guard restores the
      // inspectable Top type without forcing consumers to widen invariant endpoint types.
      const api = definition.api

      if (!HttpApi.isHttpApi(api)) {
        throw new HttpApiReferenceError({
          source: provenance,
          cause: "Expected an Effect HttpApi definition.",
        })
      }

      const spec = OpenApi.fromApi(api)

      return readHttpApi(spec, definition, provenance, schemas, includeCatalog, openApiOrigin(api))
    },
    catch: (cause) => {
      return cause instanceof HttpApiReferenceError
        ? cause
        : new HttpApiReferenceError({ source: provenance, cause })
    },
  })
})

export {
  type ContractCandidate,
  type ContractSnapshot,
  compareContractImpact,
} from "@stato/core/contract-impact"
