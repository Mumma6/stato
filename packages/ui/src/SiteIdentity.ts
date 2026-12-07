import {
  englishReaderMessages,
  type ReaderMessages,
  readerMessage,
  type SiteIdentity,
} from "@stato/core"
import type { Html } from "effect/ui/html"

export const SiteBrand = <Message>(
  html: Html.H<Message>,
  props: {
    readonly home: string
    readonly siteTitle: string
    readonly base: string
    readonly identity?: SiteIdentity
    readonly readerMessages?: ReaderMessages
  },
) => {
  const labels = (props.readerMessages ?? englishReaderMessages).shell
  const logo = props.identity?.logo
  return html.a
    .attrs({
      class: "stato-brand",
      href: props.home,
      "aria-label": readerMessage(labels.siteHome, "site", props.siteTitle),
    })
    .children(
      logo &&
        html.img.attrs({
          src: `${props.base}${logo.slice(1)}`,
          alt: "",
          class: "stato-brand-logo",
          width: "32",
          height: "32",
        }),
      props.siteTitle,
      !logo && html.span("."),
    )
}

const headerLink = <Message>(html: Html.H<Message>, link: SiteIdentity["projectLink"]) => {
  return (
    link &&
    html.a
      .attrs({ href: link.url, class: "stato-project-link", rel: "external" })
      .children(link.label)
  )
}

export const ProjectLink = <Message>(html: Html.H<Message>, identity?: SiteIdentity) => {
  return headerLink(html, identity?.projectLink)
}

export const SiteHeaderAction = <Message>(html: Html.H<Message>, identity?: SiteIdentity) => {
  return headerLink(html, identity?.headerAction)
}

export const SiteFooter = <Message>(
  html: Html.H<Message>,
  identity?: SiteIdentity,
  readerMessages = englishReaderMessages,
) => {
  const footer = identity?.footer
  const release = identity?.release
  return footer === false
    ? undefined
    : html.footer.class("stato-footer").children(
        footer ?? readerMessages.shell.builtWithStato,
        release?.channel === "preview" && html.span(readerMessages.shell.mainBranchPreview),
        release?.channel === "release" &&
          html.a
            .attrs({
              href: `https://www.npmjs.com/package/${encodeURIComponent(release.package)}/v/${release.version}`,
            })
            .children(`${release.package} v${release.version}`),
      )
}
