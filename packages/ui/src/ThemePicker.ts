import type { Html } from "effect/ui/html"

export const ThemePicker = <Message>(html: Html.H<Message>) => {
  return html.details
    .class("stato-theme-picker")
    .children(
      html.summary("Theme"),
      html.div
        .class("stato-theme-options")
        .children(
          html.button
            .attrs({ type: "button", "data-stato-set-theme": "system" })
            .children("System"),
          html.button.attrs({ type: "button", "data-stato-set-theme": "light" }).children("Light"),
          html.button.attrs({ type: "button", "data-stato-set-theme": "dark" }).children("Dark"),
        ),
    )
}
