import { SearchEntry, searchDocuments } from "@stato/search"
import { Array, Schema } from "effect"
import { Command, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { SearchRoute } from "./SearchRoute.js"
import { ThemePicker } from "./ThemePicker.js"

const SearchMessage = UiSchema.TaggedEnum({
  UpdatedQuery: { query: Schema.String },
  ChangedRoute: { route: SearchRoute },
})

export const SearchPage = Html.component({
  name: "SearchPage",
  props: Schema.Struct({
    entries: Schema.Array(SearchEntry),
    siteTitle: Schema.String,
    home: Schema.String,
    themePicker: Schema.optionalKey(Schema.Boolean),
    base: Schema.String,
    route: SearchRoute,
  }),
  model: Schema.Struct({ route: SearchRoute }),
  message: SearchMessage,
}).make({
  init: ({ props }) => {
    return { route: props.route }
  },
  update: {
    UpdatedQuery: (context, { query }) => {
      return context.run(
        Router.patchSearch(SearchRoute, context.model.route, { q: query || undefined }).pipe(
          Command.asNoop,
        ),
      )
    },
    ChangedRoute: (context, { route }) => {
      return context.evolve({ route })
    },
  },
  subscriptions: ({ model }) => {
    return [
      Router.subscription(SearchRoute, model.route, (route) => {
        return SearchMessage.ChangedRoute({ route })
      }),
    ]
  },
  view: (html, model) => {
    const query = model.route.search.q ?? ""

    const results = searchDocuments(html.props.entries, query)

    const hasQuery = query.trim().length > 0

    return html.div.class("stato-site").children(
      html.a
        .attrs({ href: "#content", rel: "external", class: "stato-skip" })
        .children("Skip to content"),
      html.header
        .class("stato-header")
        .children(
          html.a
            .attrs({ href: html.props.home, class: "stato-brand" })
            .children(html.props.siteTitle, html.span(".")),
          html.a.attr("href", html.props.home).children("Back to docs"),
          html.props.themePicker && ThemePicker(html),
        ),
      html.main.attrs({ id: "content", class: "stato-search", tabindex: "-1" }).children(
        html.h1("Search documentation"),
        html.p.class("stato-lead").children("Guides and technical references, in one place."),
        html.label.attr("for", "documentation-query").children("Search pages"),
        html.input
          .attrs({
            id: "documentation-query",
            type: "search",
            placeholder: "Search documentation…",
            "aria-controls": "search-results",
            autocomplete: "off",
          })
          .value(query)
          .on("input", ({ value }) => {
            return SearchMessage.UpdatedQuery({ query: value })
          }),
        html.p
          .attrs({ role: "status", "aria-live": "polite", "aria-atomic": "true" })
          .children(
            hasQuery
              ? `${results.length} ${results.length === 1 ? "result" : "results"}${results.length === 30 ? " (showing the first 30)" : ""}`
              : "Browse all pages below. Filtering requires JavaScript.",
          ),
        html.div.attr("id", "search-results").children(
          hasQuery && results.length === 0 && html.p("No matching pages. Try a different word."),
          html.ul.class("stato-search-results").children(
            Array.map(hasQuery ? results : html.props.entries, (result) => {
              return html.li(
                html.a.attr("href", result.url).children(result.title),
                html.p("excerpt" in result ? result.excerpt : result.description),
              )
            }),
          ),
        ),
      ),
    )
  },
})
