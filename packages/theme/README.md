# @stato/theme

The private workspace for Stato's default theme, written in native CSS. The stylesheet ships with `stato-docs`.

It provides responsive layouts, Slate surfaces, restrained blue accents, readable typography, system light/dark mode, visible focus states and shared styles for Markdown, navigation, references and interactive controls.

## Customize a consumer site

The Vite integration loads the default stylesheet automatically. Add an override file through `stato.config.ts`:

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

Overrides load after the default stylesheet, in declared order. Paths resolve from the project root and participate in dev reload. Use the `styles` array to compose files; CSS import graphs and preprocessors are not supported.

## Boundaries and verification

The workspace exports `@stato/theme/style.css`. The npm package exposes the same stylesheet at `stato-docs/theme.css`. UI owns semantic markup. This workspace owns visual defaults and CSS custom properties.

From the repository root, run `pnpm build` and `pnpm check`, then inspect `pnpm dev` in light/dark mode and mobile/desktop widths. Keep ordinary reading and native navigation usable without scripts.

See [customization](https://stato-docs.moarte6.workers.dev/guides/customization/) for tokens and styling conventions. Enable `themePicker` in your site configuration to offer persisted System, Light and Dark choices.
