import type { DocumentIndex } from "@stato/core"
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
