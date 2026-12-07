import { type EnhancementMessages, englishEnhancementMessages, readerMessage } from "@stato/core"
import { Array, Option, Schema } from "effect"
import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Field } from "effect/ui/kit"
import { childFields, fieldKey, type SchemaFormField } from "./SchemaFormModel.js"

export interface SchemaFormState {
  readonly fields: ReadonlyArray<SchemaFormField>
  readonly values: Readonly<Record<string, string>>
  readonly included: Readonly<Record<string, boolean>>
  readonly errorField: string
  readonly error: string
}

/** Rendering only: no documentation identity, source loader or Schema decoder dependency. */
export const SchemaFormControls = <Message>(
  html: Html.H<Message>,
  options: {
    readonly state: SchemaFormState
    readonly labels?: EnhancementMessages
    readonly busy: boolean
    readonly change: (key: string, value: string) => Message
    readonly toggle: (key: string) => Message
  },
) => {
  const { state, labels = englishEnhancementMessages } = options
  const render = (field: SchemaFormField, parentDisabled = false): View.Content<Message> => {
    const key = fieldKey(field.path)
    const disabled = parentDisabled || options.busy || (field.optional && !state.included[key])
    const label = field.path.length > 0 ? Array.join(field.path, ".") : labels.value
    const value =
      state.values[key] ?? (field.kind === "boolean" ? "false" : (field.choices[0] ?? ""))
    const optional =
      field.optional &&
      html.label.class("stato-form-optional").children(
        html.input
          .attr("type", "checkbox")
          .checked(state.included[key] ?? false)
          .disabled(parentDisabled || options.busy)
          .on("change", options.toggle(key)),
        readerMessage(labels.includeField, "field", label),
      )

    if (field.kind === "object") {
      return html.div.children(
        optional,
        html.fieldset.disabled(disabled).children(
          html.legend(field.path.length === 0 ? labels.input : label),
          field.description && html.p(field.description),
          Array.map(childFields(state.fields, field.path), (child) => {
            return render(child, disabled)
          }),
        ),
      )
    }

    const error = state.errorField === key ? state.error : ""

    return html.div.children(
      optional,
      Field(html, {
        key,
        props: { invalid: error !== "", described: field.description !== "" },
        view: (parts) => {
          const change = ({ value }: { readonly value: string }) => {
            return options.change(key, value)
          }
          const control =
            field.kind === "boolean"
              ? parts
                  .control(html.input)
                  .attr("type", "checkbox")
                  .checked(value === "true")
                  .disabled(disabled)
                  .on("change", options.change(key, value === "true" ? "false" : "true"))
              : field.kind === "choice"
                ? parts
                    .control(html.select)
                    .value(value)
                    .disabled(disabled)
                    .on("change", change)
                    .children(
                      Array.map(field.choices, (choice) => {
                        const label = Option.getOrElse(
                          Schema.decodeUnknownOption(Schema.fromJsonString(Schema.String))(choice),
                          () => {
                            return choice
                          },
                        )

                        return html.option.attr("value", choice).children(label)
                      }),
                    )
                : field.kind === "json"
                  ? parts
                      .control(html.textarea)
                      .attr("rows", "4")
                      .value(value)
                      .disabled(disabled)
                      .on("input", change)
                  : parts
                      .control(html.input)
                      .attrs({
                        type: "text",
                        inputmode: field.kind === "number" ? "decimal" : "text",
                      })
                      .value(value)
                      .disabled(disabled)
                      .on("input", change)

          return parts
            .root(html.div.class("stato-form-field"))
            .children(
              parts.label(html.label).children(label),
              control,
              field.description && parts.description(html.p)?.children(field.description),
              field.limitation && html.p.class("stato-reference-note").children(field.limitation),
              parts.error(html.p)?.children(error),
            )
        },
      }),
    )
  }

  return html.div.class("stato-schema-form-fields").children(
    Array.map(Array.take(state.fields, 1), (field) => {
      return render(field)
    }),
  )
}
