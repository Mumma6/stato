import { type EnhancementMessages, englishEnhancementMessages, readerMessage } from "@stato/core"
import { Effect, Record, Result, Schema } from "effect"
import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Form } from "effect/ui/kit"
import {
  type HttpApiExplorerDefinition,
  HttpApiRequestResult,
} from "./HttpApiExplorerDefinition.js"
import { SchemaFormControls } from "./SchemaFormControls.js"
import { formInput, SchemaFormField } from "./SchemaFormModel.js"
import { schemaFormPlan } from "./SchemaFormPlan.js"

const Message = UiSchema.TaggedEnum({
  Opened: {},
  Submitted: {},
  Cancelled: {},
  Reset: {},
  Changed: { key: Schema.String, value: Schema.String },
  Toggled: { key: Schema.String },
  Completed: { result: HttpApiRequestResult },
})

class SendApiRequest extends Command.Service<SendApiRequest>()("stato/SendApiRequest", {
  args: { input: Schema.Json },
  success: Message,
  mode: "switch",
}) {}

export const makeHttpApiExplorer = (
  definition: HttpApiExplorerDefinition,
  labels: EnhancementMessages = englishEnhancementMessages,
) => {
  const fields = Result.getOrElse(
    Result.try(() => {
      return schemaFormPlan(definition.input.schema)
    }),
    () => {
      return []
    },
  )
  const request = SendApiRequest.toLayer(
    Effect.succeed(({ input }) => {
      return definition.run(input).pipe(
        Effect.map((result) => {
          return Message.Completed({ result })
        }),
      )
    }),
  )

  return Html.component({
    name: "HttpApiExplorer",
    props: Schema.Struct({ title: Schema.String }),
    model: Schema.Struct({
      opened: Schema.Boolean,
      fields: Schema.Array(SchemaFormField),
      values: Schema.Record(Schema.String, Schema.String),
      included: Schema.Record(Schema.String, Schema.Boolean),
      error: Schema.String,
      errorField: Schema.String,
      result: Schema.NullOr(HttpApiRequestResult),
    }),
    message: Message,
  })
    .make({
      init: () => {
        return {
          opened: false,
          fields,
          values: {},
          included: {},
          error: "",
          errorField: "",
          result: null,
        }
      },
      update: {
        Opened: (context) => {
          return context.evolve({ opened: true })
        },
        Changed: (context, { key, value }) => {
          return context.evolve({
            values: Record.set(context.model.values, key, value),
            error: "",
            errorField: "",
            result: null,
          })
        },
        Toggled: (context, { key }) => {
          return context.evolve({
            included: Record.set(context.model.included, key, !context.model.included[key]),
            error: "",
            errorField: "",
            result: null,
          })
        },
        Reset: (context) => {
          return context.evolve({
            values: {},
            included: {},
            error: "",
            errorField: "",
            result: null,
          })
        },
        Cancelled: (context) => {
          return context
            .evolve({ error: labels.requestCancelled, result: null })
            .run(Command.interrupt(SendApiRequest))
        },
        Completed: (context, { result }) => {
          return context.evolve({
            result,
            error: result.messageKey === undefined ? result.message : labels[result.messageKey],
          })
        },
        Submitted: (context) => {
          return Result.match(
            formInput(fields, context.model.values, context.model.included, labels),
            {
              onFailure: (error) => {
                return context.evolve({
                  error: error.message,
                  errorField: error.field,
                  result: null,
                })
              },
              onSuccess: (input) => {
                return context
                  .evolve({ error: "", errorField: "", result: null })
                  .run(SendApiRequest.make({ input }))
              },
            },
          )
        },
      },
      view: (html, model) => {
        const busy = html.isRunning(SendApiRequest)

        if (!model.opened) {
          return html.div
            .class("stato-schema-explorer")
            .children(
              html.button
                .attr("type", "button")
                .on("click", Message.Opened())
                .children(labels.tryEndpoint),
            )
        }

        return html.div.class("stato-schema-explorer stato-http-explorer").children(
          html.p
            .class("stato-reference-caption")
            .children(readerMessage(labels.endpointTitle, "title", html.props.title)),
          html.p.children(`${labels.target}: `, html.code(definition.target)),
          html.p.class("stato-reference-note").children(labels.requestInstructions),
          fields.length === 0
            ? html.p(labels.requestInputUnsupported)
            : Form(html, {
                onEmit: () => {
                  return Message.Submitted()
                },
                view: (parts) => {
                  return parts.root(html.form).children(
                    SchemaFormControls(html, {
                      labels,
                      state: model,
                      busy,
                      change: (key, value) => {
                        return Message.Changed({ key, value })
                      },
                      toggle: (key) => {
                        return Message.Toggled({ key })
                      },
                    }),
                    html.div.class("stato-form-actions").children(
                      html.button
                        .attr("type", "submit")
                        .disabled(busy)
                        .children(busy ? labels.sending : labels.sendRequest),
                      busy &&
                        html.button
                          .attr("type", "button")
                          .on("click", Message.Cancelled())
                          .children(labels.cancelRequest),
                      html.button
                        .attr("type", "button")
                        .disabled(busy)
                        .on("click", Message.Reset())
                        .children(labels.reset),
                    ),
                  )
                },
              }),
          html.p.attrs({ role: "status", "aria-live": "polite" }).children(model.error),
          model.result !== null &&
            html.div
              .class("stato-http-result")
              .children(
                html.p.children(
                  model.result.status > 0 ? `HTTP ${model.result.status}` : labels.noResponse,
                ),
                model.result.body &&
                  html.pre
                    .attrs({ role: "region", "aria-label": labels.responseBody, tabindex: "0" })
                    .children(html.code(model.result.body)),
              ),
        )
      },
    })
    .pipe(Component.provide(request))
}
