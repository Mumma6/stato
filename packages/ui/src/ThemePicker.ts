import { englishEnhancementMessages } from "@stato/core"
import type { Html } from "effect/ui/html"

export const ThemePicker = <Message>(
  html: Html.H<Message>,
  labels = englishEnhancementMessages,
) => {
  return html.details
    .class("stato-theme-picker")
    .children(
      html.summary(labels.theme),
      html.div
        .class("stato-theme-options")
        .children(
          html.button
            .attrs({ type: "button", "data-stato-set-theme": "system" })
            .children(labels.themeSystem),
          html.button
            .attrs({ type: "button", "data-stato-set-theme": "light" })
            .children(labels.themeLight),
          html.button
            .attrs({ type: "button", "data-stato-set-theme": "dark" })
            .children(labels.themeDark),
        ),
    )
}
