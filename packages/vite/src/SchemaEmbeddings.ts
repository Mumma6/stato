import type { DocumentIndex } from "@stato/core"
import { contentIslands, EmbeddedSchema, MarkdownBody } from "@stato/ui"
import type { SchemaExplorerDefinitions } from "@stato/ui/explorer"
import { Array, Effect, HashMap, Option } from "effect"
import { ContentError } from "./content.js"
import type { RenderablePage } from "./render.js"

/** Resolve only existing reading artifacts. No source import or Schema reflection occurs here. */
export const embedSchemaReferences = Effect.fn("stato.embedSchemaReferences")(function* (
  pages: ReadonlyArray<RenderablePage>,
  development: boolean,
  explorers: SchemaExplorerDefinitions = {},
) {
  const schemas = HashMap.fromIterable(
    Array.flatMap(pages, (page) => {
      return page.body._tag === "SchemaReferenceBody" && page.document.reference !== undefined
        ? [
            [
              page.document.reference,
              new EmbeddedSchema({
                identity: page.document.reference,
                document: page.document,
                reference: page.body.reference,
              }),
            ] as const,
          ]
        : []
    }),
  )

  return yield* Effect.forEach(pages, (page) => {
    return Effect.gen(function* () {
      if (page.body._tag !== "MarkdownBody" || (!development && page.document.metadata.draft)) {
        return page
      }

      const missingExplorer = Array.findFirst(
        contentIslands(page.body.document.blocks),
        (island) => {
          return (
            island.name === "Schema" &&
            island.attributes.explore === "true" &&
            explorers[island.attributes.ref ?? ""] === undefined
          )
        },
      )

      if (Option.isSome(missingExplorer)) {
        return yield* new ContentError({
          source: page.document.source,
          detail: `Schema explorer ref="${missingExplorer.value.attributes.ref}" requires a matching definition in the configured schemaExplorer browser module.`,
        })
      }

      const identities = Array.dedupe(
        Array.flatMap(contentIslands(page.body.document.blocks), (island) => {
          return island.name === "Schema" && island.attributes.ref !== undefined
            ? [island.attributes.ref]
            : []
        }),
      )

      if (identities.length === 0) {
        return page
      }

      const embeddings = yield* Effect.forEach(identities, (identity) => {
        return Option.match(HashMap.get(schemas, identity), {
          onNone: () => {
            return Effect.fail(
              new ContentError({
                source: page.document.source,
                detail: `Schema embed ref="${identity}" does not select a Schema reference. Add that identity to references.schemas.`,
              }),
            )
          },
          onSome: (embedding) => {
            return Effect.succeed(embedding)
          },
        })
      })

      return {
        ...page,
        document: {
          ...page.document,
          text: Array.join(
            [
              page.document.text,
              ...Array.map(embeddings, (embedding) => {
                return `${embedding.document.metadata.title}\n${embedding.document.text}`
              }),
            ],
            "\n",
          ),
        },
        body: new MarkdownBody({ ...page.body, embeddings }),
      }
    })
  })
})

/** Publication/link resolution belongs to the index, including links inside embedded reading. */
export const publishSchemaEmbeddings = (
  page: RenderablePage,
  index: DocumentIndex,
): RenderablePage => {
  if (page.body._tag !== "MarkdownBody" || page.body.embeddings === undefined) {
    return page
  }

  return {
    ...page,
    body: new MarkdownBody({
      ...page.body,
      embeddings: Array.map(page.body.embeddings, (embedding) => {
        return new EmbeddedSchema({
          ...embedding,
          document: Option.getOrThrow(HashMap.get(index.byReference, embedding.identity)),
        })
      }),
    }),
  }
}
