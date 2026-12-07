import { Array, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Tabs } from "effect/ui/kit"
import { ContentTabsProperties } from "./ContentModels.js"
import { MarkdownContent } from "./MarkdownContent.js"

const TabsMessage = UiSchema.TaggedEnum({ SelectedTab: { value: Schema.String } })

export const ContentTabs = Html.component({
  name: "ContentTabs",
  props: ContentTabsProperties,
  model: Schema.Struct({ selected: Schema.String }),
  message: TabsMessage,
}).make({
  init: (context) => {
    return { selected: context.props.panels[0]?.title ?? "" }
  },
  update: {
    SelectedTab: (context, { value }) => {
      return context.evolve({ selected: value })
    },
  },
  view: (html, model) => {
    return Tabs(html, {
      props: {
        value: model.selected,
        tabs: Array.map(html.props.panels, (panel) => {
          return { value: panel.title }
        }),
        keepMounted: true,
        activateOnFocus: true,
      },
      onEmit: {
        Selected: ({ value }) => {
          return TabsMessage.SelectedTab({ value })
        },
      },
      view: (parts) => {
        return parts.root(html.div.class("stato-tabs")).children(
          parts.list(html.div.attr("aria-label", html.props.label)).children(
            Array.map(html.props.panels, (panel) => {
              return parts
                .tab({ element: html.button.attr("type", "button"), value: panel.title })
                .children(panel.title)
            }),
          ),
          Array.map(html.props.panels, (panel) => {
            return parts
              .panel({ element: html.div.class("stato-tab-panel"), value: panel.title })
              ?.children(
                MarkdownContent(html, {
                  document: panel.document,
                  body: panel.body,
                  highlights: html.props.highlights,
                  embeddings: html.props.embeddings ?? [],
                  interactive: true,
                  referenceLabels: html.props.referenceLabels,
                  enhancementLabels: html.props.enhancementLabels,
                  componentKey: panel.title,
                }),
              )
          }),
        )
      },
    })
  },
})
