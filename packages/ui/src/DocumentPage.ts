import {
  DeclarationUses,
  Document,
  NavigationNode,
  PageLink,
  PageNavigation,
  RelatedDocument,
  SiteIdentity,
} from "@stato/core"
import { Array, Match, Schema } from "effect"
import { Head } from "effect/ui"
import { Html } from "effect/ui/html"
import { PageBody } from "./body.js"
import { DeclarationUsesView } from "./DeclarationUsesView.js"
import { HttpApiView } from "./HttpApiView.js"
import { LinkedFrom } from "./LinkedFrom.js"
import { MarkdownContent } from "./MarkdownContent.js"
import { Sidebar, TableOfContents } from "./Navigation.js"
import { Breadcrumbs, Pagination } from "./ReadingNavigation.js"
import { RpcView } from "./RpcView.js"
import { SchemaReferenceView } from "./SchemaReferenceView.js"
import { SectionLink } from "./SectionLink.js"
import { ProjectLink, SiteBrand, SiteFooter, SiteHeaderAction } from "./SiteIdentity.js"
import { ThemePicker } from "./ThemePicker.js"

export const DocumentPage = Html.component({
  name: "DocumentPage",
  props: Schema.Struct({
    document: Document,
    body: PageBody,
    siteTitle: Schema.String,
    identity: Schema.optionalKey(SiteIdentity),
    home: Schema.String,
    themePicker: Schema.optionalKey(Schema.Boolean),
    search: Schema.optionalKey(Schema.Boolean),
    markdownHref: Schema.optionalKey(Schema.String),
    enhanceContent: Schema.optionalKey(Schema.Boolean),
    base: Schema.String,
    sidebar: Schema.Array(NavigationNode),
    shortcuts: Schema.optionalKey(Schema.Array(PageLink)),
    navigation: Schema.optionalKey(PageNavigation),
    declarationUses: Schema.optionalKey(DeclarationUses),
    linkedFrom: Schema.optionalKey(Schema.Array(RelatedDocument)),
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
    return [Head.title(`${props.document.metadata.title} · ${props.siteTitle}`)]
  },
  view: (html) => {
    const document = html.props.document
    const afterArticle = html.props.identity?.afterArticle
    const landing = document.metadata.layout === "landing"
    const next = html.props.navigation?.next
    const sidebar = {
      entries: html.props.sidebar,
      current: document.route,
      base: html.props.base,
    }

    const tableOfContents = Array.filter(document.headings, (heading) => {
      return heading.level === 2 || heading.level === 3
    })

    const title = [
      document.metadata.draft &&
        html.p.class("stato-draft").children("Draft · Development preview"),
      html.h1
        .attrs({ id: "top", "aria-label": document.metadata.title })
        .children(
          document.metadata.title,
          SectionLink(html, { id: "top", text: document.metadata.title }),
        ),
      document.metadata.description &&
        html.p.class("stato-lead").children(document.metadata.description),
    ]

    return html.div.class(landing ? "stato-site stato-landing" : "stato-site").children(
      html.a.attrs({ href: "#content", class: "stato-skip" }).children("Skip to content"),
      html.header.class("stato-header").children(
        SiteBrand(html, html.props),
        ProjectLink(html, html.props.identity),
        SiteHeaderAction(html, html.props.identity),
        html.props.shortcuts &&
          html.props.shortcuts.length > 0 &&
          html.nav.attrs({ class: "stato-shortcuts", "aria-label": "Shortcuts" }).children(
            Array.map(html.props.shortcuts, (shortcut) => {
              return html.a
                .attrs({ href: `${html.props.base}${shortcut.route.slice(1)}` })
                .children(shortcut.title)
            }),
          ),
        landing &&
          next &&
          html.a
            .attrs({
              href: `${html.props.base}${next.route.slice(1)}`,
              class: "stato-landing-guide",
              "aria-label": `Documentation: ${next.title}`,
            })
            .children("Docs"),
        html.props.search
          ? html.a
              .attrs({
                href: `${html.props.base}search/`,
                class: "stato-search-link",
                "aria-label": "Search documentation",
              })
              .children("Search")
          : html.span.class("stato-header-label").children("Documentation"),
        html.props.themePicker && ThemePicker(html),
      ),
      html.div.class(landing ? "stato-landing-layout" : "stato-layout").children(
        !landing && Sidebar(html, { key: "sidebar", props: { ...sidebar, responsive: true } }),
        html.main.attrs({ id: "content", class: "stato-main", tabindex: "-1" }).children(
          html.article.class(landing ? "stato-landing-article" : "stato-article").children(
            !landing &&
              html.props.navigation &&
              Breadcrumbs(html, {
                navigation: html.props.navigation,
                base: html.props.base,
                current: document.route,
              }),
            landing ? html.header.class("stato-landing-intro").children(title) : title,
            document.referenceSources &&
              html.dl
                .class("stato-reference-sources")
                .children(
                  html.dt("Definition"),
                  html.dd(
                    html.a
                      .attr("href", document.referenceSources.definition.url)
                      .children(html.code(document.referenceSources.definition.label)),
                  ),
                  html.dt("Selected in"),
                  html.dd(
                    html.a
                      .attr("href", document.referenceSources.selection.url)
                      .children(html.code(document.referenceSources.selection.label)),
                  ),
                ),
            document.tocTitleId &&
              html.span.attrs({
                id: document.tocTitleId,
                "aria-hidden": "true",
                class: "stato-anchor-alias",
              }),
            !landing &&
              tableOfContents.length > 0 &&
              TableOfContents(html, {
                key: "inline-toc",
                props: { headings: tableOfContents, compact: true },
              }),
            html.div.class("stato-prose").children(
              Match.value(html.props.body).pipe(
                Match.tagsExhaustive({
                  RpcBody: (body) => {
                    return RpcView(html, { content: body.content, document })
                  },
                  HttpApiBody: (body) => {
                    return HttpApiView(html, {
                      content: body.content,
                      document,
                      explorers: body.explorers ?? [],
                    })
                  },
                  MarkdownBody: (body) => {
                    return MarkdownContent(html, {
                      document,
                      body: body.document,
                      highlights: body.highlights ?? [],
                      diagrams: body.diagrams ?? [],
                      embeddings: body.embeddings ?? [],
                    })
                  },
                  SchemaReferenceBody: (body) => {
                    return SchemaReferenceView(html, { reference: body.reference, document })
                  },
                }),
              ),
            ),
            document.guideSource &&
              html.p
                .class("stato-reference-note")
                .children(
                  html.a
                    .attr("href", document.guideSource.url)
                    .children(
                      document.guideSource.mode === "edit" ? "Edit this guide" : "View source",
                    ),
                ),
            html.props.markdownHref &&
              html.p
                .class("stato-reference-note")
                .attrs(html.props.enhanceContent ? { "data-stato-copy-markdown": "" } : {})
                .children(
                  html.a
                    .attrs({ href: html.props.markdownHref, type: "text/markdown" })
                    .children("View Markdown"),
                ),
            !landing &&
              afterArticle &&
              html.p
                .class("stato-reference-note")
                .children(
                  html.a
                    .attrs({ href: afterArticle.url, rel: "external" })
                    .children(afterArticle.label),
                ),
            !landing &&
              html.props.declarationUses &&
              DeclarationUsesView(html, html.props.declarationUses),
            !landing &&
              LinkedFrom(html, { documents: html.props.linkedFrom ?? [], base: html.props.base }),
            !landing &&
              html.props.navigation &&
              Pagination(html, {
                navigation: html.props.navigation,
                base: html.props.base,
                current: document.route,
              }),
          ),
        ),
        !landing &&
          tableOfContents.length > 0 &&
          TableOfContents(html, { key: "sidebar-toc", props: { headings: tableOfContents } }),
      ),
      SiteFooter(html, html.props.identity),
    )
  },
})
