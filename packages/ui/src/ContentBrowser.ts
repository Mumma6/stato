import { EnhancementMessages, ReferenceMessages } from "@stato/core"
import { Effect, Layer, Option, Schema } from "effect"
import { BrowserHost } from "effect/ui/html"
import { ContentTabsProperties } from "./ContentModels.js"
import { ContentTabs } from "./ContentTabs.js"
import { CopyCode } from "./CopyCode.js"
import { makeHttpApiExplorer } from "./HttpApiExplorer.js"
import type { HttpApiExplorerDefinitions } from "./HttpApiExplorerDefinition.js"
import { makeSchemaExplorerComponent } from "./SchemaExplorer.js"
import type { SchemaExplorerDefinitions } from "./SchemaFormDefinition.js"

/** Explicit browser boundary; each mounted component belongs to this layer's Scope. */
export const contentBrowserLayer = (
  container: ParentNode,
  explorers: SchemaExplorerDefinitions = {},
  httpApiExplorers: HttpApiExplorerDefinitions = {},
): Layer.Layer<never, Schema.SchemaError> => {
  return Layer.effectDiscard(
    Effect.gen(function* () {
      const enhancementLabels = Schema.decodeUnknownOption(
        Schema.fromJsonString(EnhancementMessages),
      )(
        container
          .querySelector("[data-stato-enhancement-messages]")
          ?.getAttribute("data-stato-enhancement-messages"),
      )
      const referenceLabels = Schema.decodeUnknownOption(Schema.fromJsonString(ReferenceMessages))(
        container
          .querySelector("[data-stato-reference-messages]")
          ?.getAttribute("data-stato-reference-messages"),
      )
      const enhancements = Option.getOrUndefined(enhancementLabels)
      const references = Option.getOrUndefined(referenceLabels)
      yield* Effect.forEach(
        container.querySelectorAll("[data-stato-http-api]"),
        (element, index) => {
          const identity = element.getAttribute("data-stato-http-api") ?? ""
          const operation = element.getAttribute("data-stato-operation") ?? ""
          const definition = httpApiExplorers[identity]?.[operation]

          if (definition === undefined) {
            return Effect.void
          }

          element.replaceChildren()

          return BrowserHost.mountEffect(
            makeHttpApiExplorer(definition, enhancements),
            { title: operation },
            element,
            { key: `http-api-explorer-${index}`, head: false },
          )
        },
      )

      yield* Effect.forEach(container.querySelectorAll("[data-stato-tabs]"), (element, index) => {
        return Effect.gen(function* () {
          const properties = yield* Schema.decodeUnknownEffect(
            Schema.fromJsonString(ContentTabsProperties),
          )(element.getAttribute("data-stato-tabs"))

          element.classList.replace("stato-tabs-fallback", "stato-tabs-host")
          element.replaceChildren()
          yield* BrowserHost.mountEffect(
            ContentTabs,
            {
              ...properties,
              ...(enhancements === undefined ? {} : { enhancementLabels: enhancements }),
              ...(references === undefined ? {} : { referenceLabels: references }),
            },
            element,
            {
              key: `content-tabs-${index}`,
              head: false,
            },
          )
        })
      })

      yield* Effect.forEach(container.querySelectorAll("[data-stato-copy]"), (element, index) => {
        return BrowserHost.mountEffect(
          CopyCode,
          {
            value: element.getAttribute("data-stato-copy") ?? "",
            ...(enhancements?.copy === undefined ? {} : { labels: enhancements.copy }),
          },
          element,
          { key: `content-copy-${index}`, head: false },
        )
      })

      yield* Effect.forEach(
        container.querySelectorAll("[data-stato-explorer]"),
        (element, index) => {
          const identity = element.getAttribute("data-stato-explorer") ?? ""
          const definition = explorers[identity]

          if (definition === undefined) {
            return Effect.void
          }

          element.replaceChildren()

          return BrowserHost.mountEffect(
            makeSchemaExplorerComponent(definition, enhancements),
            {
              title: element.getAttribute("data-stato-explorer-title") ?? identity,
            },
            element,
            { key: `schema-explorer-${index}`, head: false },
          )
        },
      )
    }),
  )
}
