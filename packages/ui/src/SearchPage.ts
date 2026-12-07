import {
  englishReaderMessages,
  ReaderMessages,
  readerMessage,
  SiteIdentity,
  searchCountMessage,
} from "@stato/core"
import {
  SearchArtifact,
  SearchArtifactReader,
  SearchDirectoryEntry,
  SearchEdition,
  SearchEntry,
  SearchFilters,
  SearchPartition,
  SearchResult,
  searchDocuments,
} from "@stato/search"
import { Array, Effect, Layer, Schema } from "effect"
import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { browserSearchReader } from "./SearchArtifactReader.js"
import { SearchRoute } from "./SearchRoute.js"
import { SearchScopeControls } from "./SearchScopeControls.js"
import { ProjectLink, SiteBrand, SiteFooter, SiteHeaderAction } from "./SiteIdentity.js"
import { ThemePicker } from "./ThemePicker.js"

const scopeKeys = ["package", "section", "release", "locale", "wider"] as const
const queryKeys = ["q", ...scopeKeys] as const

const SearchMessage = UiSchema.TaggedEnum({
  UpdatedQuery: { query: Schema.String },
  ChangedRoute: { route: SearchRoute },
  SearchLoaded: {
    request: Schema.Number,
    results: Schema.Array(SearchResult),
    unavailable: Schema.Boolean,
  },
  ScopeChanged: {
    key: Schema.Literals(scopeKeys),
    value: Schema.String,
  },
  SearchFailed: { request: Schema.Number },
  RetriedSearch: {},
})

class ReadSearch extends Command.Service<ReadSearch>()("stato/ReadSearch", {
  args: {
    artifact: SearchArtifact,
    edition: Schema.optionalKey(SearchEdition),
    filters: SearchFilters,
    query: Schema.String,
    request: Schema.Number,
  },
  success: SearchMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const reader = yield* SearchArtifactReader

      return ({ artifact, edition, filters, query, request }) => {
        return reader.query({ artifact, edition }, query, filters).pipe(
          Effect.match({
            onSuccess: (response) => {
              return SearchMessage.SearchLoaded({ request, ...response })
            },
            onFailure: () => {
              return SearchMessage.SearchFailed({ request })
            },
          }),
        )
      }
    }),
  )
}

const searchCommand = (
  artifact: typeof SearchArtifact.Type | undefined,
  edition: typeof SearchEdition.Type | undefined,
  route: typeof SearchRoute.Type,
  request: number,
) => {
  const { q, from: _from, ...filters } = route.search
  const query = q ?? ""

  return artifact === undefined || query.trim() === ""
    ? undefined
    : ReadSearch.make({
        artifact,
        ...(edition === undefined ? {} : { edition }),
        filters,
        query,
        request,
      })
}

export const SearchPage = Html.component({
  name: "SearchPage",
  props: Schema.Struct({
    entries: Schema.Array(SearchEntry),
    artifact: Schema.optionalKey(SearchArtifact),
    edition: Schema.optionalKey(SearchEdition),
    filters: Schema.optionalKey(Schema.Array(SearchPartition)),
    directory: Schema.optionalKey(Schema.Array(SearchDirectoryEntry)),
    siteTitle: Schema.String,
    identity: Schema.optionalKey(SiteIdentity),
    home: Schema.String,
    themePicker: Schema.optionalKey(Schema.Boolean),
    base: Schema.String,
    route: SearchRoute,
    readerMessages: Schema.optionalKey(ReaderMessages),
  }),
  model: Schema.Struct({
    route: SearchRoute,
    request: Schema.Number,
    status: Schema.Literals(["directory", "loading", "failed", "loaded", "unavailable"]),
    results: Schema.Array(SearchResult),
  }),
  message: SearchMessage,
})
  .make({
    init: ({ props }) => {
      return { route: props.route, request: 0, status: "directory", results: [] }
    },
    update: {
      UpdatedQuery: (context, { query }) => {
        return context.run(
          Router.patchSearch(SearchRoute, context.model.route, { q: query || undefined }).pipe(
            Command.asNoop,
          ),
        )
      },
      ScopeChanged: (context, { key, value }) => {
        return context.run(
          Router.patchSearch(
            SearchRoute,
            context.model.route,
            { [key]: value.trim() || undefined },
            { history: "push" },
          ).pipe(Command.asNoop),
        )
      },
      ChangedRoute: (context, { route }) => {
        if (
          queryKeys.every((key) => {
            return context.model.route.search[key] === route.search[key]
          }) &&
          context.model.request !== 0
        ) {
          return context.model
        }

        const request = context.model.request + 1
        const command = searchCommand(context.props.artifact, context.props.edition, route, request)
        const update = context.evolve({
          route,
          request,
          status: command === undefined ? "directory" : "loading",
          results: [],
        })

        return command === undefined
          ? update.run(Command.interrupt(ReadSearch))
          : update.run(command)
      },
      RetriedSearch: (context) => {
        const request = context.model.request + 1
        const command = searchCommand(
          context.props.artifact,
          context.props.edition,
          context.model.route,
          request,
        )

        return command === undefined
          ? context.model
          : context.evolve({ request, status: "loading" }).run(command)
      },
      SearchLoaded: (context, { request, results, unavailable }) => {
        return request === context.model.request
          ? context.evolve({ status: unavailable ? "unavailable" : "loaded", results })
          : context.model
      },
      SearchFailed: (context, { request }) => {
        return request === context.model.request
          ? context.evolve({ status: "failed" })
          : context.model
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
      const messages = html.props.readerMessages ?? englishReaderMessages
      const { q, from: _from, ...filters } = model.route.search
      const query = q ?? ""

      const published = html.props.artifact !== undefined
      const results = published ? model.results : searchDocuments(html.props.entries, query)

      const closeMatches = results[0]?.matchedTerm !== undefined
      const countType = closeMatches ? "closeMatches" : "results"
      const capped =
        results.length === 30
          ? ` ${readerMessage(messages.search.showingFirst, "limit", new Intl.NumberFormat(messages.locale).format(30))}`
          : ""

      const hasQuery = query.trim().length > 0
      const failed = published && model.status === "failed"
      const unavailable = published && model.status === "unavailable"
      const loading =
        published && hasQuery && (model.status === "loading" || model.status === "directory")
      const directory = html.props.directory ?? html.props.entries
      const visible = hasQuery && !failed ? results : directory

      return html.div.class("stato-site").children(
        html.a
          .attrs({ href: "#content", rel: "external", class: "stato-skip" })
          .children(messages.shell.skipToContent),
        html.header
          .class("stato-header")
          .children(
            SiteBrand(html, html.props),
            ProjectLink(html, html.props.identity),
            SiteHeaderAction(html, html.props.identity),
            html.a.attr("href", html.props.home).children(messages.search.back),
            html.props.themePicker && ThemePicker(html, messages.enhancements),
          ),
        html.main.attrs({ id: "content", class: "stato-search", tabindex: "-1" }).children(
          html.h1(messages.shell.searchDocumentation),
          html.p.class("stato-lead").children(messages.search.description),
          html.label.attr("for", "documentation-query").children(messages.search.label),
          html.input
            .attrs({
              id: "documentation-query",
              type: "search",
              placeholder: messages.search.placeholder,
              "aria-controls": "search-results",
              autocomplete: "off",
            })
            .value(query)
            .on("input", ({ value }) => {
              return SearchMessage.UpdatedQuery({ query: value })
            }),
          published &&
            (html.props.edition ||
              (html.props.filters ?? []).some(({ package: owner, section }) => {
                return owner !== undefined || section !== undefined
              })) &&
            SearchScopeControls(html, {
              labels: messages.search,
              edition: html.props.edition,
              filters,
              choices: html.props.filters ?? [],
              changed: (key, value) => {
                return SearchMessage.ScopeChanged({ key, value })
              },
            }),
          html.p
            .attrs({ role: "status", "aria-live": "polite", "aria-atomic": "true" })
            .children(
              loading
                ? messages.search.loading
                : failed
                  ? messages.search.failed
                  : unavailable
                    ? messages.search.unavailable
                    : hasQuery
                      ? `${searchCountMessage(messages, countType, results.length)}${capped}`
                      : messages.search.browseWithoutFilter,
            ),
          html.div.attr("id", "search-results").children(
            failed &&
              html.button
                .attr("type", "button")
                .on("click", SearchMessage.RetriedSearch())
                .children(messages.search.retry),
            hasQuery &&
              !loading &&
              !failed &&
              !unavailable &&
              results.length === 0 &&
              html.p(messages.search.noResults),
            html.ul.class("stato-search-results").children(
              Array.map(visible, (result) => {
                return html.li(
                  html.a.attr("href", result.url).children(result.title),
                  "scope" in result &&
                    result.scope !== undefined &&
                    html.p.class("stato-search-scope-label").children(html.bdi(result.scope)),
                  "matchedTerm" in result &&
                    result.matchedTerm !== undefined &&
                    html.p.children(
                      readerMessage(messages.search.matched, "term", result.matchedTerm),
                    ),
                  html.p("excerpt" in result ? result.excerpt : result.description),
                )
              }),
            ),
          ),
        ),
        html.props.identity?.footer && SiteFooter(html, html.props.identity, messages),
      )
    },
  })
  .pipe(Component.provide(ReadSearch.layer.pipe(Layer.provide(browserSearchReader))))
