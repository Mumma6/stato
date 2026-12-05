---
title: Content components
order: 7
description: Code, callouts, cards, steps and accessible tabs in ordinary Markdown.
---

## Code blocks

Add a language to a fenced code block. Stato highlights supported languages at build time with Shiki. TypeScript, JavaScript, JSON, shell, CSS, HTML, Markdown and YAML are included. Unknown languages remain readable plain text. Code is never executed for highlighting.

```ts
import { Effect } from "effect"

const greeting = Effect.succeed("Hello, Stato")
```

Highlighting and reading work without JavaScript. A guide with ordinary code fences loads a small clipboard helper for the **Copy** button. If the browser denies clipboard access, the control explains how to copy manually. Pages with tabs or interactive references also load the content runtime.

## Show a source file

Use an empty fence with a language and `source="..."` metadata to display the actual file:

````md
```ts source="fixtures/greeting.ts"
```
````

Paths resolve from the project root, not from the Markdown file. The file is read as text; it is never imported or executed by this feature. The displayed code uses the same highlighting and optional copy controls as ordinary fences, including inside Tabs and callouts. Editing the source updates development preview automatically.

Keep the fence body empty so there is only one copy to maintain. Sources must be regular files within the project, no larger than 256 KiB. Symlinks may point inside the project; outside targets and path escapes fail with the owning page and source field. Production ignores source fences in draft pages. Source fences include entire local files.

Displaying a file does not verify it. Use the [explicit verification gate](./verified-examples.md#require-verification-before-a-production-build) when examples must pass type and runtime checks before output.

## Callouts

:::Callout{tone="tip" title="Keep it simple"}
Write ordinary Markdown inside a callout. You do not need to understand Effect to use these components.
:::

Use `:::Callout{tone="note"}`, `:::Callout{tone="tip"}` or `:::Callout{tone="warning"}`. The optional `title` overrides its visible label.

## Cards

:::Card{title="Learn how navigation works" href="/guides/reading/"}
Cards use the same validated links and deployment base as ordinary Markdown links.
:::

Use a `Card` container with required `title` and `href` attributes. Avoid nested links inside the card's text; its title supplies the navigation link.

## Steps

::::Steps
:::Step{title="Write content"}
Create a Markdown file with a title in frontmatter.
:::
:::Step{title="Preview locally"}
Run the development command and open the printed URL.
:::
::::

Wrap one or more `Step` containers in `Steps`. Every step requires a title. Use a longer outer colon fence when nesting containers.

## Tabs

::::Tabs{label="Package manager"}
:::Tab{title="pnpm"}

```sh
pnpm install
pnpm dev
```
:::
:::Tab{title="npm"}

```sh
npm install
npm run dev
```
:::
::::

`Tabs` requires at least two direct `Tab` containers with unique titles. Use the arrow keys, Home and End to navigate tabs. Without JavaScript, every panel is shown with its title.

This initial vocabulary does not support nested Tabs or headings inside panels. Keep navigation headings outside the group so links and the table of contents remain reachable. Invalid structure or attributes fail with the source file and problem.

## Project components

A project component can turn changing application data into a table, instructions or a policy that appears in several guides. This feature is available in the local release candidate. Set `components: "components.ts"` in `stato.config.ts`. In that module, export your named components:

```ts
import { Schema } from "effect"
import { defineMarkdownComponent } from "stato-docs/components"

const loans = { book: 21, magazine: 7 }

export default {
  LoanTerms: defineMarkdownComponent(
    Schema.Struct({ format: Schema.Literals(["book", "magazine"]) }),
    ({ format }) => {
      return `Borrow this ${format} for **${loans[format]} days**.`
    },
  ),
}
```

Use the component on its own line in any guide:

```md
::LoanTerms{format="book"}
```

Stato checks each attribute against the component's Effect Schema. The renderer receives the decoded values. Return a Markdown string using the same headings, links, tables and built-in components as an authored guide. Headings appear in the page outline, links resolve from the calling page and readers can search the rendered text. Style the result with `[data-stato-component="LoanTerms"]` in your site's stylesheet.

The module runs at build time with the same permissions as your site configuration. Import data suitable for publication and treat interpolated strings as Markdown. Use a fresh PascalCase name for each component. Components take attributes only. Their output may use built-in directives. Calls to other project components, including recursive calls, fail during compilation.

## Styling and static delivery

The theme uses semantic CSS variables, including `--stato-code-token-keyword`, `--stato-code-token-string` and `--stato-code-token-comment`. Components contain no hardcoded colors. Light and dark themes use the same token names.

Set `enhanceContent: false` in `stato.config.ts` to retain highlighted code and all static panels without a content browser script. Local search has its own `search` setting. Markdown uses the components listed on this page.

### Consumer overrides

Add `styles: ["styles.css"]` to your configuration. Paths resolve from the project root. Stato appends these native CSS files after its theme, in the declared order, and reloads when they change. Override tokens rather than copying the default stylesheet:

```css
:root {
  --stato-radius: 0.75rem;
}
```

These are plain CSS overrides, not a preprocessor entry point. Use the `styles` array instead of CSS `@import` for composition. Assets belong in `public/`; relative URLs in overrides resolve from the emitted `stato.css` location under the configured base.
