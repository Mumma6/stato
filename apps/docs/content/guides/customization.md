---
title: Customize the theme
description: Change your site's appearance with native CSS and semantic design tokens.
order: 8
---

## Start with the default

Stato ships a responsive Slate/blue theme with readable typography, subtle borders, visible focus states and system light/dark mode. It uses native CSS; you do not need a component library or CSS framework.

## Put your project in the header

Place your logo in `public/library-mark.png`. Set the header and footer once in `stato.config.ts` to use them on guides, generated references, search and missing pages.

```ts
import type { StatoConfig } from "stato-docs"

export default {
  site: {
    title: "Book catalog",
    logo: "/library-mark.png",
    projectLink: { label: "Library website", url: "https://library.example.org/" },
    footer: "Book catalog · Library developer documentation",
  },
} satisfies StatoConfig
```

The logo sits beside the site title. Their link returns to the manual's home page. The separate project link opens the product or repository in the same tab. Stato adds the deployment base to the logo path and checks that the file exists. Use a public image that works against both light and dark backgrounds.

Set `site.footer` to your own text or `false` to omit the footer. Omit these options to keep the default appearance. These settings require Stato 0.1.1 or later.

The [downloadable library project](/stato-example-effect-http-api-1.0.0.tgz) includes the complete configuration in `presentation/stato.config.ts`, its logo in `public/` and a matching light/dark palette. Copy that configuration over the example’s `stato.config.ts` to try it.

## Add an override file

Create `styles.css` beside `stato.config.ts`, then register it:

```ts
import type { StatoConfig } from "stato-docs"

export default {
  site: { title: "My project" },
  styles: ["styles.css"],
} satisfies StatoConfig
```

```css
:root {
  --stato-width: 48rem;
  --stato-radius: 0.75rem;
}
```

The files load after the default stylesheet, in the order listed. Paths resolve from the project root and edits reload development preview. Prefer token overrides to copying the entire theme.

These are plain CSS files. Use the `styles` array to compose them; CSS `@import` graphs and preprocessors are not supported by this integration.

## Useful tokens

| Tokens                                                                                  | Control                                                                  |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `--stato-bg`, `--stato-surface`                                                         | Page and raised/code surfaces.                                           |
| `--stato-text`, `--stato-muted`                                                         | Main and supporting text.                                                |
| `--stato-accent`, `--stato-accent-soft`                                                 | Links, focus and quiet accent surfaces.                                  |
| `--stato-border`, `--stato-line`                                                        | Divider color and shared border.                                         |
| `--stato-font`, `--stato-mono`                                                          | Reading and code font stacks.                                            |
| `--stato-body-size`, `--stato-title-size`, `--stato-lead-size`, `--stato-small-size`    | Typography hierarchy.                                                    |
| `--stato-width`                                                                         | Article width.                                                           |
| `--stato-layout-width`, `--stato-sidebar-width`, `--stato-layout-gutter`                | Maximum layout width, desktop sidebar width and space at the page edges. |
| `--stato-radius`, `--stato-shadow`                                                      | Shared rounding and subtle elevation.                                    |
| `--stato-space-1` through `--stato-space-16`                                            | Existing spacing steps; available steps are 1, 2, 3, 4, 6, 8, 12 and 16. |
| `--stato-mobile-navigation-height`                                                      | Maximum narrow-screen navigation-list height.                            |
| `--stato-code-token-keyword`, `--stato-code-token-string`, `--stato-code-token-comment` | Common syntax-highlighting roles.                                        |

The package's `style.css` is the authoritative token list. Stateful behavior stays in Effect UI; styling stays in CSS.

## Choose a theme

The default follows the reader’s operating system. Add `themePicker: true` to `stato.config.ts` to offer **System**, **Light**, and **Dark** in the header. The choice stays with the reader in their browser. With content enhancement disabled, the site follows system appearance.

## Style both palettes

Use `light-dark()` for overrides that should follow either the system or the selected theme. Check text and link contrast in both modes.

```css
:root {
  --stato-accent: light-dark(#1e40af, #93c5fd);
  --stato-accent-soft: light-dark(#eff6ff, #172b49);
}
```

CSS follows system appearance when browser scripts are off.

## Fonts and assets

Font stacks fall back to local system fonts; Stato requires no external font service. Put a font or image you supply in `public/`. Relative URLs in overrides resolve from the emitted `stato.css` under the site's base, so `url("./fonts/example.woff2")` refers to `public/fonts/example.woff2`.

Keep reading width comfortable and verify mobile layout, keyboard focus, code scrolling and both palettes after styling changes.

## Table cell width

The default theme keeps table cells at least `--stato-table-cell-min-width` (8rem) wide and scrolls the table inside the article on narrow screens. Override this token when your content needs wider or more compact columns. Inline code identifiers remain unbroken; code and table focus indicators must stay visible for keyboard readers.

## Add a header or article link

Add `site.headerAction` when readers need one more link beside the project
link, such as a service status page. Add `site.afterArticle` to share a
documentation issue link across guides and generated references.

```ts
import type { StatoConfig } from "stato-docs"

export default {
  site: {
    title: "Catalog API",
    projectLink: { label: "Source", url: "https://example.org/catalog/source" },
    headerAction: { label: "Service status", url: "https://status.example.org/" },
    afterArticle: { label: "Report a documentation issue", url: "https://example.org/catalog/issues" },
  },
} satisfies StatoConfig
```

Each link takes one label and an absolute HTTP or HTTPS URL. The article link
comes after the source and Markdown actions and before related reading. It
also appears at the end of the published Markdown. Landing, search and
missing-page views have no article link. Both links work with JavaScript
disabled. Use a header shortcut for an internal guide or reference.
