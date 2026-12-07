import * as path from "node:path"
import { referenceIdentity } from "@stato/core"
import { HttpApiBody, RpcBody, SchemaReferenceBody } from "@stato/ui"
import { Array, Effect, FileSystem, HashMap, Schema } from "effect"
import { type ConfigEnv, loadConfigFromFile } from "vite"
import { type CliDeclaration, cliPage } from "./CliPublication.js"
import { ContentError } from "./content.js"
import type { SchemaDeclaration } from "./DeclarationPublication.js"
import type { HttpDeclaration } from "./HttpDeclarationPublication.js"
import type { RpcDeclaration } from "./RpcDeclarationPublication.js"

/** Only explicitly selected definition modules are evaluated, using Vite's TS loader. */
export const loadReferences = Effect.fn("stato.loadReferences")(function* (
  root: string,
  entry: string,
  env: ConfigEnv,
  onDependencies: (paths: ReadonlyArray<string>) => void,
  includeCatalog = false,
) {
  const file = path.resolve(root, entry)

  const [schemas, httpApiAdapter, selections, rpcAdapter] = yield* Effect.all([
    Effect.tryPromise(() => {
      return import("@stato/docgen")
    }),
    Effect.tryPromise(() => {
      return import("@stato/docgen/http-api")
    }),
    Effect.tryPromise(() => {
      return import("@stato/docgen/references")
    }),
    Effect.tryPromise(() => {
      return import("@stato/docgen/rpc")
    }),
  ]).pipe(
    Effect.mapError((cause) => {
      return new ContentError({
        source: file,
        detail: `Cannot load reference adapters. Install a compatible @stato/docgen package for configured references. ${cause.message}`,
      })
    }),
  )

  const loaded = yield* Effect.tryPromise({
    try: () => {
      return loadConfigFromFile(env, file, root, "silent")
    },
    catch: (cause) => {
      return new ContentError({
        source: file,
        detail: `Cannot evaluate reference module: ${cause instanceof Error ? cause.message : String(cause)}${cause instanceof Error && /cannot find (?:package|module)|failed to resolve/i.test(cause.message) ? "\nCheck the import spelling and build the workspace package before building the docs. Its package exports must point to files that already exist." : ""}`,
      })
    },
  })

  if (!loaded) {
    return yield* new ContentError({
      source: file,
      detail: "Reference module could not be loaded.",
    })
  }

  yield* Effect.sync(() => {
    return onDependencies([file, ...loaded.dependencies])
  })

  const selected = yield* Schema.decodeUnknownEffect(selections.References)(loaded.config).pipe(
    Effect.mapError((cause) => {
      return new ContentError({ source: file, detail: cause.message })
    }),
  )

  const pages = yield* Effect.forEach(selected.schemas ?? [], (definition) => {
    return schemas.generateSchemaReference(entry, definition).pipe(
      Effect.map(({ document, reference, catalog }) => {
        return {
          document,
          body: new SchemaReferenceBody({ reference }),
          catalog,
        }
      }),
      Effect.mapError((cause) => {
        return new ContentError({ source: file, detail: cause.message })
      }),
    )
  })

  const apis = yield* Effect.forEach(selected.apis ?? [], (definition) => {
    return httpApiAdapter
      .generateHttpApiReference(entry, definition, selected.schemas ?? [], includeCatalog)
      .pipe(
        Effect.mapError((cause) => {
          return new ContentError({ source: file, detail: cause.message })
        }),
      )
  })

  const fileSystem = yield* FileSystem.FileSystem
  const specPaths = Array.flatMap(selected.openApis ?? [], ({ source, files }) => {
    return Array.map([source, ...(files ?? [])], (file) => {
      return path.resolve(root, file)
    })
  })
  const dependencies = [file, ...loaded.dependencies, ...specPaths]
  yield* Effect.sync(() => {
    return onDependencies(dependencies)
  })
  const openApis = yield* Effect.forEach(selected.openApis ?? [], (definition) => {
    return Effect.gen(function* () {
      const fail = (cause: { readonly message: string }) => {
        return new ContentError({ source: definition.source, detail: cause.message })
      }
      const trustedRoot = yield* fileSystem.realPath(root).pipe(Effect.mapError(fail))
      const read = Effect.fn("stato.readOpenApiFile")(function* (file: string) {
        const failFile = (cause: { readonly message: string }) => {
          return new ContentError({ source: file, detail: cause.message })
        }
        const canonical = yield* fileSystem
          .realPath(path.resolve(root, file))
          .pipe(Effect.mapError(failFile))
        if (canonical !== path.resolve(trustedRoot, file)) {
          return yield* new ContentError({
            source: file,
            detail: "Select a local OpenAPI file without symbolic links.",
          })
        }

        return yield* fileSystem.readFileString(canonical).pipe(Effect.mapError(failFile))
      })
      const artifact = yield* read(definition.source)
      const files = yield* Effect.forEach(definition.files ?? [], (file) => {
        return read(file).pipe(
          Effect.map((contents) => {
            return [file, contents] as const
          }),
        )
      })

      return yield* selections
        .generateExternalOpenApi(definition, artifact, includeCatalog, Object.fromEntries(files))
        .pipe(Effect.mapError(fail))
    })
  })

  const rpcs = yield* Effect.forEach(selected.rpcs ?? [], (definition) => {
    return rpcAdapter
      .generateRpcReference(entry, definition, selected.schemas ?? [], includeCatalog)
      .pipe(
        Effect.mapError((cause) => {
          return new ContentError({ source: file, detail: cause.message })
        }),
      )
  })

  const clis = yield* Effect.forEach(selected.clis ?? [], (definition) => {
    return selections.generateCliReference(definition).pipe(
      Effect.mapError((cause) => {
        return new ContentError({ source: file, detail: cause.message })
      }),
      Effect.flatMap((generated) => {
        return cliPage(entry, generated)
      }),
    )
  })

  return {
    cliDeclarations: Array.map(clis, ({ catalog }): CliDeclaration => {
      return catalog
    }),
    rpcDeclarations: Array.flatMap(rpcs, ({ catalog }): ReadonlyArray<RpcDeclaration> => {
      return catalog === undefined ? [] : [catalog]
    }),
    httpDeclarations: Array.flatMap(
      [...apis, ...openApis],
      ({ catalog }): ReadonlyArray<HttpDeclaration> => {
        return catalog === undefined ? [] : [catalog]
      },
    ),
    schemaDeclarations: Array.map(pages, ({ document, body, catalog }): SchemaDeclaration => {
      return {
        documentId: document.id,
        side: body.reference.side,
        name: catalog.name,
        fields: catalog.fields,
        opaqueBehavior: catalog.opaqueBehavior,
        limitations: body.reference.limitations,
      }
    }),
    schemas: HashMap.fromIterable(
      Array.flatMap(selected.schemas ?? [], (definition) => {
        return definition.draft
          ? []
          : [[referenceIdentity("schema", definition.name), definition.schema] as const]
      }),
    ),
    pages: [
      ...Array.map(clis, ({ document, body }) => {
        return { document, body }
      }),
      ...Array.map(pages, ({ document, body }) => {
        return { document, body }
      }),
      ...Array.map(rpcs, ({ document, content }) => {
        return { document, body: new RpcBody({ content }) }
      }),
      ...Array.map([...apis, ...openApis], ({ document, content }) => {
        return {
          document,
          body: new HttpApiBody({ content }),
        }
      }),
    ],
    resources: Array.map(
      Array.filter([...apis, ...openApis, ...rpcs], (api) => {
        return env.command === "serve" || !api.document.metadata.draft
      }),
      (api) => {
        return { ...api.resource, owner: api.document.route }
      },
    ),
    dependencies,
  }
})
