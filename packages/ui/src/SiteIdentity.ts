import type { SiteIdentity } from "@stato/core"
import type { Html } from "effect/ui/html"

export const SiteBrand = <Message>(
  html: Html.H<Message>,
  props: {
    readonly home: string
    readonly siteTitle: string
    readonly base: string
    readonly identity?: SiteIdentity
  },
) => {
  const logo = props.identity?.logo
  return html.a
    .attrs({
      class: "stato-brand",
      href: props.home,
      "aria-label": `${props.siteTitle} home`,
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

export const ProjectLink = <Message>(html: Html.H<Message>, identity?: SiteIdentity) => {
  const link = identity?.projectLink
  return (
    link &&
    html.a
      .attrs({ href: link.url, class: "stato-project-link", rel: "external" })
      .children(link.label)
  )
}

export const SiteFooter = <Message>(html: Html.H<Message>, identity?: SiteIdentity) => {
  const footer = identity?.footer
  return footer === false
    ? undefined
    : html.footer
        .class("stato-footer")
        .children(
          footer ?? "Built with Stato",
          footer === undefined && html.span("The Effect-native documentation framework."),
        )
}
