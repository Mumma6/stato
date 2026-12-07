import {
  allocateHeadings,
  type Document,
  type ReferenceContent,
  referenceIdentity,
} from "@stato/core"
import { Array, Effect, HashMap, Option, Order, Record, Schema } from "effect"
import type * as Representation from "effect/SchemaRepresentation"

import { hasOpaqueSchemaBehavior } from "./SchemaBehavior.js"
import { ReferenceError, SchemaDefinition, schemaRoute } from "./SchemaDefinition.js"
import { fields, limits } from "./SchemaFields.js"
import { description, projectedConstraints, references } from "./SchemaReflection.js"
import { typeText } from "./SchemaTypeText.js"

type Node = Representation.Representation

export const generateSchemaReference = Effect.fn("stato.generateSchemaReference")(function* (
  source: string,
  input: unknown,
) {
  const definition = yield* Schema.decodeUnknownEffect(SchemaDefinition)(input).pipe(
    Effect.mapError((cause) => {
      return new ReferenceError({ source, cause })
    }),
  )

  return yield* Effect.try({
    try: () => {
      const side = definition.side ?? "encoded"

      const inspected = Schema.toRepresentation(
        side === "type" ? Schema.toType(definition.schema) : definition.schema,
      )

      const title = definition.title ?? definition.name
      const route = definition.route ?? schemaRoute(definition.name)
      const rootName =
        inspected.representation._tag === "Reference" ? inspected.representation.$ref : undefined
      const root =
        rootName === undefined || !Object.hasOwn(inspected.references, rootName)
          ? inspected.representation
          : (inspected.references[rootName] ?? inspected.representation)
      const summary = definition.description ?? description(root)
      const nodes = [
        ["Overview", inspected.representation] as const,
        ...Array.sort(
          Record.toEntries(inspected.references),
          Order.mapInput(Order.String, ([name]: readonly [string, Node]) => {
            return name
          }),
        ),
      ]

      const headings = allocateHeadings(
        Array.map(nodes, ([title]) => {
          return { text: title, level: 2 }
        }),
      )

      const anchors = HashMap.fromIterable(
        Array.zip(
          Array.map(nodes, ([name]) => {
            return name
          }),
          Array.map(headings, (heading) => {
            return heading.id
          }),
        ),
      )

      const target = (name: string) => {
        return `#${Option.getOrThrow(HashMap.get(anchors, name))}`
      }

      const inspectedSections = Array.map(nodes, ([title, node], index) => {
        return fields(node, index === 0 || title === rootName ? undefined : title)
      })
      const reference: ReferenceContent = {
        side,
        ...(definition.guide === undefined ? {} : { guide: definition.guide }),
        sections: Array.map(nodes, ([title, node], index) => {
          return {
            title,
            type: typeText(node),
            description: description(node),
            constraints: projectedConstraints(node),
            targets: Array.map(references(node), target),
            fields: Array.map(
              inspectedSections[index] ?? [],
              ({ propertyPath: _propertyPath, constraintFacts: _constraintFacts, ...field }) => {
                return {
                  ...field,
                  targets: Array.map(field.targets, target),
                }
              },
            ),
          }
        }),
        limitations: Array.dedupe(
          Array.flatMap(nodes, ([, node]) => {
            return limits(node)
          }),
        ),
      }

      const links = Array.map(
        Array.dedupe(
          Array.flatMap(nodes, ([, node]) => {
            return references(node)
          }),
        ),
        (name) => {
          return { image: false, target: target(name) }
        },
      )

      const document: Document = {
        reference: referenceIdentity("schema", definition.name),
        id: `schema:${source}#${definition.name}`,
        source: `${source}#${definition.name}`,
        route,
        ...(definition.referenceSources === undefined
          ? {}
          : { referenceSources: definition.referenceSources }),
        metadata: {
          title,
          ...(summary ? { description: summary } : {}),
          ...(definition.socialImage === undefined ? {} : { socialImage: definition.socialImage }),
          ...(definition.draft === undefined ? {} : { draft: definition.draft }),
          ...(definition.order === undefined ? {} : { order: definition.order }),
        },
        headings: Array.map(headings, (heading, index) => {
          const section = reference.sections[index]
          const fields = section?.fields ?? []

          if (fields.length === 0) {
            return section === undefined
              ? heading
              : {
                  ...heading,
                  searchText: [section.type, section.description, ...section.constraints].join(" "),
                }
          }

          return {
            ...heading,
            searchText: [section?.type, section?.description, ...(section?.constraints ?? [])].join(
              " ",
            ),
            declarations: Array.map(fields, (field) => {
              return {
                name: field.name,
                ...(field.anchor === undefined ? {} : { id: field.anchor }),
                detail: [
                  field.type,
                  field.required ? "Required" : "Optional",
                  field.description,
                  ...field.constraints,
                ]
                  .filter(Boolean)
                  .join(" · "),
              }
            }),
          }
        }),
        links: [
          ...links,
          ...(definition.guide === undefined ? [] : [{ target: definition.guide, image: false }]),
        ],
        text: Array.join(
          Array.flatMap(reference.sections, (section) => {
            return [
              section.title,
              section.type,
              section.description,
              ...section.constraints,
              ...Array.flatMap(section.fields, (field) => {
                return [field.name, field.type, field.description, ...field.constraints]
              }),
            ]
          }),
          "\n",
        ),
      }

      return {
        document,
        reference,
        catalog: {
          name: definition.name,
          opaqueBehavior:
            hasOpaqueSchemaBehavior(definition.schema.ast) || reference.limitations.length > 0,
          fields: Array.flatMap(inspectedSections, (fields, index) => {
            return index === 0 || nodes[index]?.[0] === rootName ? fields : []
          }),
        },
      }
    },
    catch: (cause) => {
      return new ReferenceError({ source: `${source}#${definition.name}`, cause })
    },
  })
})
