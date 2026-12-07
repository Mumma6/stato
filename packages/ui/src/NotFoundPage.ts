import { englishReaderMessages, ReaderMessages, SiteIdentity } from "@stato/core"
import { Schema } from "effect"
import { Head } from "effect/ui"
import { Html } from "effect/ui/html"
import { ProjectLink, SiteBrand, SiteFooter, SiteHeaderAction } from "./SiteIdentity.js"
import { ThemePicker } from "./ThemePicker.js"

/** Recovery is ordinary static navigation, independent of browser hydration. */
export const NotFoundPage = Html.component({
  name: "NotFoundPage",
  props: Schema.Struct({
    siteTitle: Schema.String,
    identity: Schema.optionalKey(SiteIdentity),
    home: Schema.String,
    themePicker: Schema.optionalKey(Schema.Boolean),
    base: Schema.String,
    search: Schema.Boolean,
    readerMessages: Schema.optionalKey(ReaderMessages),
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
  head: ({ props }) => {
    return [
      Head.title(
        `${(props.readerMessages ?? englishReaderMessages).notFound.title} · ${props.siteTitle}`,
      ),
    ]
  },
  view: (html) => {
    const messages = html.props.readerMessages ?? englishReaderMessages

    return html.div
      .class("stato-site")
      .children(
        html.a
          .attrs({ href: "#content", class: "stato-skip" })
          .children(messages.shell.skipToContent),
        html.header
          .class("stato-header")
          .children(
            SiteBrand(html, html.props),
            ProjectLink(html, html.props.identity),
            SiteHeaderAction(html, html.props.identity),
            html.span.class("stato-header-label").children(messages.shell.documentation),
            html.props.themePicker && ThemePicker(html, messages.enhancements),
          ),
        html.main
          .attrs({ id: "content", class: "stato-main stato-not-found", tabindex: "-1" })
          .children(
            html.p.class("stato-header-label").children(messages.notFound.badge),
            html.h1(messages.notFound.heading),
            html.p.class("stato-lead").children(messages.notFound.explanation),
            html.p(html.a.attr("href", html.props.home).children(messages.notFound.back)),
            html.props.search &&
              html.p(
                html.a
                  .attr("href", `${html.props.base}search/`)
                  .children(messages.shell.searchDocumentation),
              ),
          ),
        SiteFooter(html, html.props.identity, messages),
      )
  },
})
