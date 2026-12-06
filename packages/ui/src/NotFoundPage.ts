import { SiteIdentity } from "@stato/core"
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
    return [Head.title(`Page not found · ${props.siteTitle}`)]
  },
  view: (html) => {
    return html.div
      .class("stato-site")
      .children(
        html.a.attrs({ href: "#content", class: "stato-skip" }).children("Skip to content"),
        html.header
          .class("stato-header")
          .children(
            SiteBrand(html, html.props),
            ProjectLink(html, html.props.identity),
            SiteHeaderAction(html, html.props.identity),
            html.span.class("stato-header-label").children("Documentation"),
            html.props.themePicker && ThemePicker(html),
          ),
        html.main
          .attrs({ id: "content", class: "stato-main stato-not-found", tabindex: "-1" })
          .children(
            html.p.class("stato-header-label").children("404 · Page not found"),
            html.h1("This page could not be found."),
            html.p
              .class("stato-lead")
              .children("The address may have changed, or the page may no longer be available."),
            html.p(html.a.attr("href", html.props.home).children("Back to documentation")),
            html.props.search &&
              html.p(
                html.a.attr("href", `${html.props.base}search/`).children("Search documentation"),
              ),
          ),
        SiteFooter(html, html.props.identity),
      )
  },
})
