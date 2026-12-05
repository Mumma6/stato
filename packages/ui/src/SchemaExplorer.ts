import { Array, Effect, Option, Record, Result, Schema, SchemaIssue } from "effect"
import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Form } from "effect/ui/kit"
import { SchemaFormControls } from "./SchemaFormControls.js"
import type { SchemaExplorerDefinition } from "./SchemaFormDefinition.js"
import { fieldKey, formInput, SchemaFormField } from "./SchemaFormModel.js"
import { schemaFormPlan } from "./SchemaFormPlan.js"

export const SchemaExplorerMessage = UiSchema.TaggedEnum({
  Opened: {},
  Reset: {},
  Submitted: {},
  Changed: { key: Schema.String, value: Schema.String },
  Toggled: { key: Schema.String },
  Validated: { valid: Schema.Boolean, message: Schema.String, path: Schema.Array(Schema.String) },
})

export class ValidateSchemaInput extends Command.Service<ValidateSchemaInput>()(
  "stato/ValidateSchemaInput",
  {
    args: { input: Schema.Json },
    success: SchemaExplorerMessage,
    mode: "switch",
  },
) {}

/** The generic form owns interaction; the browser-selected original Schema owns validation. */
export const makeSchemaExplorerComponent = (definition: SchemaExplorerDefinition) => {
  const validation = ValidateSchemaInput.toLayer(
    Effect.succeed(({ input }) => {
      return Effect.suspend(() => {
        return definition.validate(input)
      }).pipe(
        Effect.timeout("3 seconds"),
        Effect.match({
          onSuccess: () => {
            return SchemaExplorerMessage.Validated({
              valid: true,
              message: "Valid input.",
              path: [],
            })
          },
          onFailure: (error) => {
            const issues = Schema.isSchemaError(error)
              ? SchemaIssue.makeFormatterStandardSchemaV1()(error.issue).issues
              : []
            const path = Array.map(issues[0]?.path ?? [], (segment) => {
              return String(typeof segment === "object" ? segment.key : segment)
            })

            return SchemaExplorerMessage.Validated({ valid: false, message: error.message, path })
          },
        }),
        Effect.catchCause(() => {
          return Effect.succeed(
            SchemaExplorerMessage.Validated({
              valid: false,
              message:
                "The validator could not complete. Check the browser-safe Schema definition.",
              path: [],
            }),
          )
        }),
      )
    }),
  )
  const planned = Result.try(() => {
    return schemaFormPlan(definition.schema)
  })
  const fields = Result.getOrElse(planned, () => {
    return []
  })

  return Html.component({
    name: "SchemaExplorer",
    props: Schema.Struct({ title: Schema.String }),
    model: Schema.Struct({
      opened: Schema.Boolean,
      fields: Schema.Array(SchemaFormField),
      values: Schema.Record(Schema.String, Schema.String),
      included: Schema.Record(Schema.String, Schema.Boolean),
      status: Schema.Literals(["idle", "valid", "invalid"]),
      error: Schema.String,
      errorField: Schema.String,
    }),
    message: SchemaExplorerMessage,
  })
    .make({
      init: () => {
        return {
          opened: false,
          fields,
          values: {},
          included: {},
          status: "idle",
          error: "",
          errorField: "",
        }
      },
      update: {
        Opened: (context) => {
          return context.evolve({ opened: true })
        },
        Changed: (context, { key, value }) => {
          return context.evolve({
            values: Record.set(context.model.values, key, value),
            status: "idle",
            error: "",
            errorField: "",
          })
        },
        Toggled: (context, { key }) => {
          return context.evolve({
            included: Record.set(context.model.included, key, !context.model.included[key]),
            status: "idle",
            error: "",
            errorField: "",
          })
        },
        Reset: (context) => {
          return context.evolve({
            values: {},
            included: {},
            status: "idle",
            error: "",
            errorField: "",
          })
        },
        Submitted: (context) => {
          return Result.match(formInput(fields, context.model.values, context.model.included), {
            onFailure: (error) => {
              return context.evolve({
                status: "invalid",
                error: error.message,
                errorField: error.field,
              })
            },
            onSuccess: (input) => {
              return context
                .evolve({ status: "idle", error: "", errorField: "" })
                .run(ValidateSchemaInput.make({ input }))
            },
          })
        },
        Validated: (context, { valid, message, path }) => {
          const field = Array.findLast(fields, (field) => {
            return (
              field.kind !== "object" &&
              field.path.length <= path.length &&
              Array.every(field.path, (part, index) => {
                return path[index] === part
              })
            )
          })

          return context.evolve({
            status: valid ? "valid" : "invalid",
            error: message,
            errorField: valid
              ? ""
              : Option.match(field, {
                  onNone: () => {
                    return ""
                  },
                  onSome: (field) => {
                    return fieldKey(field.path)
                  },
                }),
          })
        },
      },
      view: (html, model) => {
        const busy = html.isRunning(ValidateSchemaInput)

        if (fields.length === 0) {
          return html.p
            .class("stato-reference-note")
            .children(
              "This Schema cannot be edited by the current form renderer. Its static reference remains available.",
            )
        }

        if (!model.opened) {
          return html.div
            .class("stato-schema-explorer")
            .children(
              html.button
                .attr("type", "button")
                .on("click", SchemaExplorerMessage.Opened())
                .children("Try this schema"),
            )
        }

        return html.div.class("stato-schema-explorer").children(
          html.p.class("stato-reference-caption").children(`Test ${html.props.title}`),
          html.p
            .class("stato-reference-note")
            .children(
              "Enter encoded input. Validation runs in this browser using the original Schema. Use test values.",
            ),
          Form(html, {
            onEmit: () => {
              return SchemaExplorerMessage.Submitted()
            },
            view: (parts) => {
              return parts.root(html.form).children(
                SchemaFormControls(html, {
                  state: model,
                  busy,
                  change: (key, value) => {
                    return SchemaExplorerMessage.Changed({ key, value })
                  },
                  toggle: (key) => {
                    return SchemaExplorerMessage.Toggled({ key })
                  },
                }),
                html.div.class("stato-form-actions").children(
                  html.button
                    .attr("type", "submit")
                    .disabled(busy)
                    .children(busy ? "Validating…" : "Validate input"),
                  html.button
                    .attr("type", "button")
                    .disabled(busy)
                    .on("click", SchemaExplorerMessage.Reset())
                    .children("Reset"),
                ),
                html.p
                  .attrs({ role: "status", "aria-live": "polite", "data-status": model.status })
                  .children(model.error),
              )
            },
          }),
        )
      },
    })
    .pipe(Component.provide(validation))
}
