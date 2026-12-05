import { Heading, NavigationEntry } from "@stato/core"
import { Array, Schema } from "effect"
import { Html } from "effect/ui/html"

export const Sidebar = Html.component({
  name: "Sidebar",
  props: Schema.Struct({
    entries: Schema.Array(NavigationEntry),
    responsive: Schema.optionalKey(Schema.Boolean),
    current: Schema.String,
    base: Schema.String,
    compact: Schema.optionalKey(Schema.Boolean),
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
    const compact = html.props.compact ?? false

    const { entries, current, base } = html.props
    const renderEntry = (entry: NavigationEntry, grouped = false) => {
      return html.li
        .attr(
          "style",
          grouped || entry.depth === 0 ? undefined : `--stato-nav-depth: ${entry.depth}`,
        )
        .children(
          entry.route === undefined
            ? html.span.class("stato-nav-group").children(entry.title)
            : html.a
                .attrs({
                  href: `${base}${entry.route.slice(1)}`,
                  "aria-current": entry.route === current ? "page" : undefined,
                })
                .children(entry.title),
        )
    }

    const isSection = (entry: NavigationEntry) => {
      return entry.route === undefined && entry.directory === undefined && entry.depth === 0
    }

    const links = html.ul(
      Array.map(entries, (entry, index) => {
        if (isSection(entry)) {
          const pages = Array.takeWhile(Array.drop(entries, index + 1), (candidate) => {
            return candidate.group === entry.title && candidate.route !== undefined
          })

          const active = Array.some(pages, (page) => {
            return page.route === current
          })

          return html.li.class("stato-nav-section").children(
            html.details.attr("open", active ? "" : undefined).children(
              html.summary(entry.title),
              html.ul(
                Array.map(pages, (page) => {
                  return renderEntry(page, true)
                }),
              ),
            ),
          )
        }

        return entry.group === undefined && renderEntry(entry)
      }),
    )

    const navigation = html.nav
      .attrs({
        id: html.props.responsive ? "sidebar" : undefined,
        "aria-label": "Documentation pages",
      })
      .children(links)

    if (html.props.responsive) {
      return html.div
        .class("stato-sidebar stato-sidebar-responsive")
        .children(
          html.details
            .class("stato-sidebar-toggle")
            .children(html.summary.attr("aria-controls", "sidebar").children("Browse docs")),
          navigation,
        )
    }

    if (compact) {
      return html.details
        .class("stato-sidebar stato-sidebar-compact")
        .children(html.summary("Browse docs"), navigation)
    }

    return html.div.attrs({ class: "stato-sidebar", id: "sidebar" }).children(navigation)
  },
})

export const TableOfContents = Html.component({
  name: "TableOfContents",
  props: Schema.Struct({
    headings: Schema.Array(Heading),
    compact: Schema.optionalKey(Schema.Boolean),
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
          html.summary("On this page"),
          html.nav.attr("aria-label", "On this page").children(links),
        )
    }

    return html.nav
      .attrs({ id: "toc", class: "stato-toc", "aria-label": "On this page" })
      .children(html.p("On this page"), links)
  },
})
