import type { Document, DocumentIndex } from "@stato/core"
import { Array } from "effect"

/** Shared escaping for generated XML and HTML attribute values. */
export const escapeMarkup = (value: string): string => {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

export const documentLanguage = (locale = "en") => {
  const language = new Intl.Locale(locale)
  const info: unknown =
    "getTextInfo" in language && typeof language.getTextInfo === "function"
      ? language.getTextInfo()
      : undefined
  const rtl =
    typeof info === "object" && info !== null && "direction" in info && info.direction === "rtl"

  return `lang="${escapeMarkup(locale)}" dir="${rtl ? "rtl" : "ltr"}"`
}

export const canonicalUrl = (origin: string, base: string, route: string): string => {
  return new URL(`${base}${route.slice(1)}`, origin).href
}

export const sitemapFor = (index: DocumentIndex, origin: string, base: string): string => {
  const urls = Array.map(
    Array.filter(index.documents, (document) => {
      return !document.metadata.draft
    }),
    (document) => {
      return `<url><loc>${escapeMarkup(canonicalUrl(origin, base, document.route))}</loc></url>`
    },
  )

  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${Array.join(urls, "")}</urlset>`
}

export const socialPreviewFor = (
  document: Document,
  origin: string,
  base: string,
  defaultImage?: string,
) => {
  const { title, description, socialImage = defaultImage } = document.metadata
  const image = socialImage?.startsWith("/")
    ? new URL(`${base}${socialImage.slice(1)}`, origin).href
    : socialImage
  const fields = {
    title,
    description: description?.trim() ? description : undefined,
    image,
  }
  const meta = (attribute: "property" | "name", key: string, value: string) => {
    return `<meta ${attribute}="${key}" content="${escapeMarkup(value)}">`
  }

  return [
    meta("property", "og:type", "website"),
    meta("property", "og:url", canonicalUrl(origin, base, document.route)),
    meta("name", "twitter:card", image === undefined ? "summary" : "summary_large_image"),
    ...Object.entries(fields).flatMap(([key, value]) => {
      return value === undefined
        ? []
        : [meta("property", `og:${key}`, value), meta("name", `twitter:${key}`, value)]
    }),
  ].join("")
}
