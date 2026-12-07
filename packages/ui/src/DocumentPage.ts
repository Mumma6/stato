import {
  DeclarationUses,
  Document,
  englishReaderMessages,
  NavigationNode,
  NavigationSectionLink,
  PageLink,
  PageNavigation,
  ReaderMessages,
  RelatedDocument,
  readerMessage,
  rpcContractLabel,
  SiteIdentity,
  schemaSectionLabel,
} from "@stato/core"
import { Array, Match, Record, Schema } from "effect"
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
    editionHref: Schema.optionalKey(Schema.String),
    readerMessages: Schema.optionalKey(ReaderMessages),
    enhanceContent: Schema.optionalKey(Schema.Boolean),
    base: Schema.String,
    sidebar: Schema.Array(NavigationNode),
    navigationDirectoryHref: Schema.optionalKey(Schema.String),
    sections: Schema.optionalKey(Schema.Array(NavigationSectionLink)),
    activeSection: Schema.optionalKey(Schema.String),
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
    const messages = html.props.readerMessages ?? englishReaderMessages
    const document = html.props.document
    const afterArticle = html.props.identity?.afterArticle
    const landing = document.metadata.layout === "landing"
    const next = html.props.navigation?.next
    const sidebar = {
      entries: html.props.sidebar,
      current: document.route,
      base: html.props.base,
      labels: messages.navigation,
      ...(html.props.navigationDirectoryHref === undefined
        ? {}
        : { directoryHref: html.props.navigationDirectoryHref }),
    }

    const headingLabels: Readonly<Record<string, string>> = Match.value(html.props.body).pipe(
      Match.tagsExhaustive({
        SchemaReferenceBody: (body) => {
          return Record.fromEntries(
            Array.map(body.reference.sections, (section, index) => {
              return [
                document.headings[index]?.id ?? "",
                schemaSectionLabel(section.title, index, messages.references),
              ] as const
            }),
          )
        },
        RpcBody: (body) => {
          return Record.fromEntries(
            Array.flatMap(body.content.methods, (method) => {
              return Array.map(method.contracts, (contract) => {
                return [contract.id, rpcContractLabel(contract.label, messages.references)] as const
              })
            }),
          )
        },
        HttpApiBody: (body) => {
          return Record.fromEntries(
            Array.map(body.content.schemas, (schema) => {
              return [
                schema.id,
                readerMessage(messages.references.schemaTitle, "name", schema.name),
              ] as const
            }),
          )
        },
        MarkdownBody: () => {
          return {}
        },
      }),
    )
    const tableOfContents = Array.map(
      Array.filter(document.headings, (heading) => {
        return heading.level === 2 || heading.level === 3
      }),
      (heading) => {
        return { ...heading, text: headingLabels[heading.id] ?? heading.text }
      },
    )

    const title = [
      document.metadata.draft && html.p.class("stato-draft").children(messages.shell.preview),
      html.h1
        .attrs({ id: "top", "aria-label": document.metadata.title })
        .children(
          document.metadata.title,
          SectionLink(html, { id: "top", text: document.metadata.title }, messages.enhancements),
        ),
      document.metadata.description &&
        html.p.class("stato-lead").children(document.metadata.description),
    ]

    return html.div
      .class(landing ? "stato-site stato-landing" : "stato-site")
      .attrs(
        html.props.enhanceContent && html.props.readerMessages
          ? {
              "data-stato-reference-messages": JSON.stringify(messages.references),
              "data-stato-enhancement-messages": JSON.stringify(messages.enhancements),
            }
          : {},
      )
      .children(
        html.a
          .attrs({ href: "#content", class: "stato-skip" })
          .children(messages.shell.skipToContent),
        html.header.class("stato-header").children(
          SiteBrand(html, html.props),
          ProjectLink(html, html.props.identity),
          SiteHeaderAction(html, html.props.identity),
          html.props.sections &&
            html.nav
              .attrs({ class: "stato-shortcuts", "aria-label": messages.navigation.sections })
              .children(
                Array.map(html.props.sections, ({ id, title, route }) => {
                  return html.a
                    .attrs({
                      href: `${html.props.base}${route.slice(1)}`,
                      "aria-current": id === html.props.activeSection ? "true" : undefined,
                    })
                    .children(title)
                }),
              ),
          html.props.shortcuts &&
            html.props.shortcuts.length > 0 &&
            html.nav
              .attrs({ class: "stato-shortcuts", "aria-label": messages.shell.shortcuts })
              .children(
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
                "aria-label": readerMessage(messages.shell.docsFor, "title", next.title),
              })
              .children(messages.shell.docs),
          html.props.search
            ? html.span.class("stato-search-control").children(
                html.a
                  .attrs({
                    href: `${html.props.base}search/${html.props.activeSection === undefined ? "" : `?section=${encodeURIComponent(html.props.activeSection)}`}`,
                    "data-stato-search-shortcut": html.props.enhanceContent ? "" : undefined,
                    class: "stato-search-link",
                    "aria-label": messages.shell.searchDocumentation,
                  })
                  .children(messages.shell.search),
                html.props.enhanceContent &&
                  html.kbd
                    .attrs({ hidden: "", "aria-hidden": "true", class: "stato-search-shortcut" })
                    .children("Ctrl / ⌘ K"),
              )
            : html.span.class("stato-header-label").children(messages.shell.documentation),
          html.props.themePicker && ThemePicker(html, messages.enhancements),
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
                  labels: messages.navigation,
                }),
              landing ? html.header.class("stato-landing-intro").children(title) : title,
              landing &&
                html.props.navigationDirectoryHref &&
                html.a
                  .attr("href", html.props.navigationDirectoryHref)
                  .children(messages.navigation.pages),
              document.referenceSources &&
                html.dl
                  .class("stato-reference-sources")
                  .children(
                    html.dt(messages.references.definition),
                    html.dd(
                      html.a
                        .attr("href", document.referenceSources.definition.url)
                        .children(html.code(document.referenceSources.definition.label)),
                    ),
                    html.dt(messages.references.selectedIn),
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
                  props: { headings: tableOfContents, compact: true, labels: messages.navigation },
                }),
              html.div.class("stato-prose").children(
                Match.value(html.props.body).pipe(
                  Match.tagsExhaustive({
                    RpcBody: (body) => {
                      return RpcView(html, {
                        content: body.content,
                        document,
                        labels: messages.references,
                        enhancements: messages.enhancements,
                      })
                    },
                    HttpApiBody: (body) => {
                      return HttpApiView(html, {
                        content: body.content,
                        document,
                        explorers: body.explorers ?? [],
                        labels: messages.references,
                        enhancements: messages.enhancements,
                      })
                    },
                    MarkdownBody: (body) => {
                      return MarkdownContent(html, {
                        document,
                        body: body.document,
                        highlights: body.highlights ?? [],
                        diagrams: body.diagrams ?? [],
                        embeddings: body.embeddings ?? [],
                        referenceLabels: messages.references,
                        enhancementLabels: messages.enhancements,
                      })
                    },
                    SchemaReferenceBody: (body) => {
                      return SchemaReferenceView(html, {
                        reference: body.reference,
                        document,
                        labels: messages.references,
                        enhancements: messages.enhancements,
                      })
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
                        document.guideSource.mode === "edit"
                          ? messages.shell.editGuide
                          : messages.shell.viewSource,
                      ),
                  ),
              html.props.editionHref &&
                html.p
                  .class("stato-reference-note")
                  .children(
                    html.a
                      .attr("href", html.props.editionHref)
                      .children(messages.shell.otherEditions),
                  ),
              html.props.markdownHref &&
                html.p
                  .class("stato-reference-note")
                  .attrs(html.props.enhanceContent ? { "data-stato-copy-markdown": "" } : {})
                  .children(
                    html.a
                      .attrs({ href: html.props.markdownHref, type: "text/markdown" })
                      .children(messages.shell.viewMarkdown),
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
                DeclarationUsesView(html, html.props.declarationUses, messages.references.usedBy),
              !landing &&
                LinkedFrom(html, { documents: html.props.linkedFrom ?? [], base: html.props.base }),
              !landing &&
                html.props.navigation &&
                Pagination(html, {
                  navigation: html.props.navigation,
                  base: html.props.base,
                  current: document.route,
                  labels: messages.navigation,
                }),
            ),
          ),
          !landing &&
            tableOfContents.length > 0 &&
            TableOfContents(html, {
              key: "sidebar-toc",
              props: { headings: tableOfContents, labels: messages.navigation },
            }),
        ),
        SiteFooter(html, html.props.identity, messages),
      )
  },
})
