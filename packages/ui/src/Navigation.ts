import {
  englishReaderMessages,
  Heading,
  NavigationNode,
  navigationContains,
  ReaderMessages,
} from "@stato/core"
import { Array, Schema } from "effect"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"

export const Sidebar = Html.component({
  name: "Sidebar",
  props: Schema.Struct({
    entries: Schema.Array(NavigationNode),
    responsive: Schema.optionalKey(Schema.Boolean),
    current: Schema.String,
    base: Schema.String,
    compact: Schema.optionalKey(Schema.Boolean),
    directoryHref: Schema.optionalKey(Schema.String),
    labels: Schema.optionalKey(ReaderMessages.fields.navigation),
  }),
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => {
    return {}
  },
  update: (context) => {
    return context.model
  },
  view: (html) => {
    const labels = html.props.labels ?? englishReaderMessages.navigation
    const compact = html.props.compact ?? false

    const { entries, current, base } = html.props
    const renderLink = (node: NavigationNode) => {
      return node.route === undefined
        ? html.span.class("stato-nav-group").children(node.title)
        : html.a
            .attrs({
              href: `${base}${node.route.slice(1)}`,
              "aria-current": node.route === current ? "page" : undefined,
            })
            .children(node.title)
    }
    const renderEntry = (node: NavigationNode): View.Content<never, never> => {
      if (node.children.length === 0) {
        return html.li(renderLink(node))
      }

      return html.li
        .class("stato-nav-section")
        .children(
          html.details
            .attr("open", !node.collapsed || navigationContains(node, current) ? "" : undefined)
            .children(
              html.summary(node.title),
              html.ul(
                node.route !== undefined && html.li(renderLink(node)),
                Array.map(node.children, renderEntry),
              ),
            ),
        )
    }
    const links = html.ul(Array.map(entries, renderEntry))

    const navigation = html.nav
      .attrs({
        id: html.props.responsive ? "sidebar" : undefined,
        "aria-label": labels.pages,
      })
      .children(
        html.props.directoryHref &&
          html.a.attr("href", html.props.directoryHref).children(labels.pages),
        links,
      )

    if (html.props.responsive) {
      return html.div
        .class("stato-sidebar stato-sidebar-responsive")
        .children(
          html.details
            .class("stato-sidebar-toggle")
            .children(html.summary.attr("aria-controls", "sidebar").children(labels.browse)),
          navigation,
        )
    }

    if (compact) {
      return html.details
        .class("stato-sidebar stato-sidebar-compact")
        .children(html.summary(labels.browse), navigation)
    }

    return html.div.attrs({ class: "stato-sidebar", id: "sidebar" }).children(navigation)
  },
})

export const TableOfContents = Html.component({
  name: "TableOfContents",
  props: Schema.Struct({
    headings: Schema.Array(Heading),
    compact: Schema.optionalKey(Schema.Boolean),
    labels: Schema.optionalKey(ReaderMessages.fields.navigation),
  }),
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => {
    return {}
  },
  update: (context) => {
    return context.model
  },
  view: (html) => {
    const labels = html.props.labels ?? englishReaderMessages.navigation
    const links = html.ul(
      Array.map(html.props.headings, (heading) => {
        return html.li
          .attr("data-level", String(heading.level))
          .children(
            html.a.attr("href", `#${encodeURIComponent(heading.id)}`).children(heading.text),
          )
      }),
    )

    if (html.props.compact) {
      return html.details
        .class("stato-toc-inline")
        .children(
          html.summary(labels.onThisPage),
          html.nav.attr("aria-label", labels.onThisPage).children(links),
        )
    }

    return html.nav
      .attrs({ id: "toc", class: "stato-toc", "aria-label": labels.onThisPage })
      .children(html.p(labels.onThisPage), links)
  },
})
