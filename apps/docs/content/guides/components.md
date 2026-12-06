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

Paths resolve from the project root. Stato reads the file as text and displays it with the same highlighting and copy controls as other code blocks, including inside tabs and callouts. Editing the source updates the development preview automatically.

Keep the fence body empty. The block displays the entire file, which must be inside the project and at most 256 KiB. Symlinks must also resolve inside the project. During production builds, Stato skips sources used only in draft pages.

Add [Schema verification for a JSON file](./verified-examples.md#check-a-json-example-against-a-schema) or set up [type and runtime checks for TypeScript examples](./verified-examples.md#require-verification-before-a-production-build).

### Show a named region

In a checkout build, mark a named excerpt using these full-line comments in the source file:

```ts
// #region greeting
export const greet = (name: string): string => {
  return `Hello, ${String.trim(name)}!`
}
// #endregion greeting
```

Select it with an empty fence:

````md
```ts source="fixtures/greeting.ts" region="greeting"
```
````

The example above is sourced from the docs app's `fixtures/greeting.ts`:

```ts source="fixtures/greeting.ts" region="greeting"
```

Names are case-sensitive and use letters, digits, underscores or hyphens. The selected opening and closing comments stay outside the excerpt. Indentation stays intact. If regions are nested, select the inner one to omit its marker comments, or select the outer one to keep its contiguous source lines. Markers must close in reverse opening order and names must be unique within the file. The build reports marker errors using the original file line numbers and identifies the referring fence.

The excerpt supplies the displayed code, code copy and processed Markdown. It does not execute or verify that code. Keep `verify="@ref/schema:Name"` on whole-file JSON fences. Use your existing type and runtime checks to verify the source program separately.

## Callouts

:::Callout{tone="tip" title="Preview before sharing"}
Run `npm run build` and then `npm run preview` to open the same files you will upload.
:::

To add that callout to a guide, write:

```md
:::Callout{tone="tip" title="Preview before sharing"}
Run `npm run build` and then `npm run preview` to open the same files you will upload.
:::
```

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

Copy this structure into your page:

```md
::::Steps
:::Step{title="Write content"}
Create a Markdown file with a title in frontmatter.
:::
:::Step{title="Preview locally"}
Run the development command and open the printed URL.
:::
::::
```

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

To offer two versions of an install command, wrap the panels in one labeled group:

```md
::::Tabs{label="Package manager"}
:::Tab{title="npm"}
Run `npm install`.
:::
:::Tab{title="pnpm"}
Run `pnpm install`.
:::
::::
```

`Tabs` requires at least two direct `Tab` containers with unique titles. Use the arrow keys, Home and End to navigate tabs. Without JavaScript, every panel is shown with its title.

Keep tabs at one level and put section headings outside the panels so readers can reach them from the table of contents. Invalid structure or attributes fail with the source file and problem.

## Project components

A project component can turn changing application data into a table, instructions or a policy that appears in several guides. For a project component that imports Schema, declare the matching Effect version in your docs project with `npm install -D effect@4.2.0`. Set `components: "components.ts"` in `stato.config.ts`. In that module, export your named components:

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

## Show a code change

Add `lines="1:-,2:+,3-4:!"` after the fence language. Here `-` marks
removed lines, `+` marks added lines, and `!` emphasizes lines. Use
comma-separated line numbers or inclusive ranges without spaces or overlaps.

```ts lines="1:-,2:+,3:!"
const retries = 0
const retries = 3
const delay = 100
```

The example shows the markers in HTML and published Markdown. **Copy code**
copies the revised example with its indentation and without the removed lines or
markers. When using `source` or `region`, put `lines` last and count from the
first displayed line. Stato reports invalid numbers at the fence.

## Show a project file tree

Use `FileTree` for a short example layout. Put `TreeFile` directives directly
inside the tree or a `TreeDirectory`. Use a separate directory for each path
segment. Names can include spaces.

::::::FileTree{label="Starter layout"}
:::TreeDirectory{name="content"}
::TreeFile{name="index.md"}
::TreeFile{name="Quick start.md"}
:::
::TreeFile{name="stato.config.ts"}
::::::

The tree is a set of nested lists in HTML and published Markdown. Stato displays
the names in the order you wrote them. It does not read the filesystem.
