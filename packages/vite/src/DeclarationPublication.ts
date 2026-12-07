import * as path from "node:path"
import {
  type DeclarationCatalogOptions,
  type DocumentIndex,
  documentAnchorsFor,
  type ReferenceField,
} from "@stato/core"
import {
  type DeclarationConstraint,
  type DeclarationRecord,
  declarationCatalogFilename,
  makeDeclarationCatalog,
} from "@stato/core/declaration-catalog"
import { Array, Effect, HashMap, Option } from "effect"
import { type CliDeclaration, cliCatalogFacts } from "./CliPublication.js"
import type { GuideCodeExample } from "./CodeExampleEvidence.js"
import { ContentError } from "./ContentError.js"
import type { Page } from "./content.js"
import type { VerifiedExample } from "./ExampleVerifier.js"
import { guideCatalogFacts } from "./GuideDeclarationPublication.js"
import { type HttpDeclaration, httpCatalogFacts } from "./HttpDeclarationPublication.js"
import { type RpcDeclaration, rpcCatalogFacts } from "./RpcDeclarationPublication.js"

export interface SchemaDeclaration {
  readonly documentId: string
  readonly name: string
  readonly side: "encoded" | "type"
  readonly fields: ReadonlyArray<
    ReferenceField & {
      readonly propertyPath?: ReadonlyArray<string>
      readonly constraintFacts: ReadonlyArray<DeclarationConstraint>
    }
  >
  readonly opaqueBehavior: boolean
  readonly limitations: ReadonlyArray<string>
}

export const publishDeclarationCatalog = Effect.fn("stato.publishDeclarationCatalog")(function* (
  options: typeof DeclarationCatalogOptions.Type,
  index: DocumentIndex,
  base: string,
  declarations: {
    readonly schema: ReadonlyArray<SchemaDeclaration>
    readonly http: ReadonlyArray<HttpDeclaration>
    readonly cli: ReadonlyArray<CliDeclaration>
    readonly rpc: ReadonlyArray<RpcDeclaration>
    readonly examples: ReadonlyArray<GuideCodeExample>
    readonly programChecks: ReadonlyArray<VerifiedExample>
    readonly authored: ReadonlyArray<Page>
  },
  root: string,
  content: string,
  selection?: string,
) {
  const relative =
    selection === undefined ? undefined : path.relative(root, path.resolve(root, selection))
  const location =
    relative === undefined ||
    relative === "" ||
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
      ? undefined
      : { kind: "source" as const, path: relative.split(path.sep).join("/") }
  const evidence = [
    { kind: "declared", basis: "effect-schema", ...(location ? { location } : {}) },
  ] as const

  const records = Array.flatMap(
    declarations.schema,
    ({
      documentId,
      name,
      side,
      fields,
      limitations,
      opaqueBehavior,
    }): ReadonlyArray<DeclarationRecord> => {
      const document = Option.getOrUndefined(HashMap.get(index.byId, documentId))
      if (document === undefined || document.metadata.draft) {
        return []
      }

      const route = `${base}${document.route.slice(1)}`
      const anchors = documentAnchorsFor(document)
      const coordinateGroups = Array.groupBy(
        Array.filter(fields, (field) => {
          return field.propertyPath !== undefined
        }),
        (field) => {
          return JSON.stringify(field.propertyPath)
        },
      )
      const projectedFields = Array.flatMap(
        Object.values(coordinateGroups),
        ([field, ...others]): ReadonlyArray<DeclarationRecord> => {
          if (
            field.propertyPath === undefined ||
            field.anchor === undefined ||
            others.length > 0 ||
            !anchors.includes(field.anchor)
          ) {
            return []
          }

          return [
            {
              key: {
                package: options.package,
                kind: "schema",
                name,
                path: Array.map(field.propertyPath, (key) => {
                  return { kind: "field", key }
                }),
                side,
              },
              citation: { route, fragment: field.anchor },
              ...(field.description === "" ? {} : { description: field.description }),
              evidence,
              facts: [
                {
                  kind: "schema-field",
                  displayType: field.type,
                  required: field.required,
                  constraints: field.constraintFacts,
                },
              ],
            },
          ]
        },
      )
      const reported =
        projectedFields.length === fields.length
          ? limitations
          : [
              ...limitations,
              "Fields without unique stable property paths and public anchors are omitted.",
            ]

      return [
        {
          key: { package: options.package, kind: "schema", name, path: [], side },
          citation: { route },
          ...(document.metadata.description === undefined
            ? {}
            : { description: document.metadata.description }),
          evidence,
          facts: [
            ...(opaqueBehavior
              ? [{ kind: "schema-behavior" as const, state: "unobserved" as const }]
              : []),
            ...Array.map(reported, (reason) => {
              return { kind: "schema-limit" as const, reason }
            }),
          ],
        },
        ...projectedFields,
      ]
    },
  )

  const selected = HashMap.fromIterable(
    Array.flatMap(records, ({ key }) => {
      return key.kind === "schema" && key.path.length === 0 && key.side === "encoded"
        ? [[key.name, key] as const]
        : []
    }),
  )
  const http = httpCatalogFacts(options.package, index, base, declarations.http, selected)
  const rpc = rpcCatalogFacts(options.package, index, base, declarations.rpc, selected, {
    kind: "declared",
    basis: "effect-rpc",
    ...(location === undefined ? {} : { location }),
  })
  const cli = cliCatalogFacts(options.package, index, base, declarations.cli, location?.path)
  const published = [...records, ...http.records, ...rpc.records, ...cli]
  const guides = guideCatalogFacts(
    options.package,
    index,
    base,
    published,
    declarations.examples,
    { project: root, content },
    declarations.programChecks,
    declarations.authored,
  )
  const catalog = yield* makeDeclarationCatalog(
    options,
    [...published, ...guides.records],
    [...http.edges, ...rpc.edges, ...guides.edges],
  ).pipe(
    Effect.mapError((cause) => {
      return new ContentError({
        source: selection ?? declarationCatalogFilename,
        detail: cause.message,
      })
    }),
  )

  return {
    catalog,
    resource: {
      fileName: declarationCatalogFilename,
      contentType: "application/json; charset=utf-8",
      content: `${JSON.stringify(catalog, null, 2)}\n`,
    },
  }
})
