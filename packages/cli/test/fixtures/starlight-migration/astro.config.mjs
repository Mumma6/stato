import starlight from "@astrojs/starlight"
import { defineConfig } from "astro/config"

throw new Error("The migration inventory must never evaluate this file")

export const locales = {
  root: { label: "English", lang: "en" },
  de: { label: "Deutsch", lang: "de" },
}

export default defineConfig({
  base: "/old-docs",
  integrations: [
    starlight({
      title: "Example handbook",
      defaultLocale: "root",
      locales,
      sidebar: [
        "index",
        { label: "Guides", items: [{ autogenerate: { directory: "guides" } }] },
        { label: "English guide", slug: "guides/start" },
        { label: "External help", link: "https://example.test/help" },
        ...computed,
      ],
    }),
  ],
})
