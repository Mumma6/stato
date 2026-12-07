import { CopyMessages } from "@stato/core"
import { Context, Data, Effect, Layer, Schema, Struct } from "effect"
import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

import { copyFeedback, englishCopyMessages, writeClipboard } from "./BrowserClipboard.js"

export class ClipboardFailure extends Data.TaggedError("ClipboardFailure")<{
  readonly cause: unknown
}> {}

export class Clipboard extends Context.Service<
  Clipboard,
  {
    readonly write: (value: string) => Effect.Effect<void, ClipboardFailure>
  }
>()("@stato/ui/Clipboard") {
  static readonly browserLayer = Layer.succeed(
    Clipboard,
    Clipboard.of({
      write: Effect.fn("Clipboard.write")(function* (value: string) {
        return yield* Effect.tryPromise({
          try: () => {
            return writeClipboard(value)
          },
          catch: (cause) => {
            return new ClipboardFailure({ cause })
          },
        })
      }),
    }),
  )
}

export const CopyCodeMessage = UiSchema.TaggedEnum({
  RequestedCopy: {},
  Copied: {},
  FailedCopy: {},
})

export class WriteClipboard extends Command.Service<WriteClipboard>()("stato/WriteClipboard", {
  args: { value: Schema.String },
  success: CopyCodeMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const clipboard = yield* Clipboard

      return ({ value }) => {
        return clipboard.write(value).pipe(
          Effect.match({
            onSuccess: () => {
              return CopyCodeMessage.Copied()
            },
            onFailure: () => {
              return CopyCodeMessage.FailedCopy()
            },
          }),
        )
      }
    }),
  )
}

export const CopyCode = Html.component({
  name: "CopyCode",
  props: Schema.Struct({
    value: Schema.String,
    labels: Schema.optionalKey(CopyMessages.mapFields(Struct.map(Schema.optionalKey))),
  }),
  model: Schema.Struct({ status: Schema.Literals(["idle", "copied", "failed"]) }),
  message: CopyCodeMessage,
})
  .make({
    init: () => {
      return { status: "idle" }
    },
    update: {
      RequestedCopy: (context) => {
        return context
          .evolve({ status: "idle" })
          .run(WriteClipboard.make({ value: context.props.value }))
      },
      Copied: (context) => {
        return context.evolve({ status: "copied" })
      },
      FailedCopy: (context) => {
        return context.evolve({ status: "failed" })
      },
    },
    view: (html, model) => {
      const labels = { ...englishCopyMessages, ...html.props.labels }
      const feedback = copyFeedback(labels)[model.status]
      return html.div
        .class("stato-copy-control")
        .children(
          html.button
            .attrs({ type: "button", "aria-label": labels.copyCode })
            .disabled(html.isRunning(WriteClipboard))
            .on("click", CopyCodeMessage.RequestedCopy())
            .children(feedback.label),
          html.span
            .attrs({ role: "status", "aria-live": "polite" })
            .children(feedback.announcement),
        )
    },
  })
  .pipe(Component.provide(WriteClipboard.layer.pipe(Layer.provide(Clipboard.browserLayer))))
