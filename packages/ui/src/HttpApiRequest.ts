import { Array, Effect, Ref, Result, Schema, Scope, Stream } from "effect"
import {
  FetchHttpClient,
  HttpClient,
  HttpClientError,
  HttpClientRequest,
  HttpClientResponse,
} from "effect/http"
import { HttpApiRequestResult } from "./HttpApiExplorerModel.js"

const responseLimit = 64 * 1024

/** The transport is scoped per submission; official clients retain encoding and response decoding. */
export const runHttpApiRequest = <Input>(
  target: string,
  decode: Effect.Effect<Input, Schema.SchemaError>,
  execute: (input: Input) => Effect.Effect<Schema.Json, unknown, HttpClient.HttpClient>,
) => {
  return Effect.gen(function* () {
    const state = yield* Ref.make({ status: 0, body: "", message: "" })
    const result = yield* Effect.gen(function* () {
      const input = yield* decode
      const original = yield* HttpClient.HttpClient
      const scope = yield* Effect.scope
      const client = original.pipe(
        HttpClient.withScope,
        HttpClient.transformResponse(Effect.provideService(Scope.Scope, scope)),
        HttpClient.mapRequestEffect((request) => {
          if (!request.url.startsWith("/") || request.url.startsWith("//")) {
            return Effect.fail(
              new HttpClientError.HttpClientError({
                reason: new HttpClientError.InvalidUrlError({
                  request,
                  description: "Explorer calls require an API-relative path.",
                }),
              }),
            )
          }

          return Effect.succeed(
            request.pipe(
              HttpClientRequest.prependUrl(target),
              HttpClientRequest.removeHeader("authorization"),
              HttpClientRequest.removeHeader("cookie"),
            ),
          )
        }),
        HttpClient.transformResponse((response) => {
          return Effect.gen(function* () {
            const received = yield* response
            yield* Ref.update(state, (state) => {
              return { ...state, status: received.status }
            })
            const chunks = yield* received.stream.pipe(
              Stream.runFoldEffect(
                () => {
                  return { size: 0, chunks: Array.empty<Uint8Array<ArrayBuffer>>() }
                },
                (accumulated, chunk) => {
                  if (accumulated.size + chunk.byteLength > responseLimit) {
                    return Ref.update(state, (state) => {
                      return { ...state, message: "Response exceeds the 64 KiB limit." }
                    }).pipe(
                      Effect.andThen(
                        Effect.fail(
                          new HttpClientError.HttpClientError({
                            reason: new HttpClientError.DecodeError({
                              request: received.request,
                              response: received,
                              description: "Response exceeds the 64 KiB limit.",
                            }),
                          }),
                        ),
                      ),
                    )
                  }

                  return Effect.succeed({
                    size: accumulated.size + chunk.byteLength,
                    chunks: [...accumulated.chunks, new Uint8Array(chunk)],
                  })
                },
              ),
            )
            const body = yield* Effect.promise(() => {
              return new Blob(chunks.chunks).text()
            })
            yield* Ref.update(state, (state) => {
              return { ...state, body }
            })

            return HttpClientResponse.fromWeb(
              received.request,
              new Response(
                received.status === 204 || received.status === 205 || received.status === 304
                  ? null
                  : new Blob(chunks.chunks),
                { status: received.status, headers: received.headers },
              ),
            )
          })
        }),
      )

      yield* execute(input).pipe(Effect.provideService(HttpClient.HttpClient, client))

      return "Request completed and response matched the contract."
    }).pipe(
      Effect.scoped,
      Effect.provide(FetchHttpClient.layer),
      Effect.provideService(HttpClient.TracerPropagationEnabled, false),
      Effect.provideService(FetchHttpClient.RequestInit, {
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
      }),
      Effect.timeout("10 seconds"),
      Effect.result,
    )
    const response = yield* Ref.get(state)

    return new HttpApiRequestResult({
      status: response.status,
      body: response.body,
      successful: Result.isSuccess(result),
      message:
        response.message ||
        Result.match(result, {
          onSuccess: (message) => {
            return message
          },
          onFailure: (error) => {
            return Schema.isSchemaError(error)
              ? error.message
              : "Request failed, timed out, or did not match the contract. Check the target and CORS settings."
          },
        }),
    })
  }).pipe(
    Effect.catchCause(() => {
      return Effect.succeed(
        new HttpApiRequestResult({
          status: 0,
          body: "",
          successful: false,
          message: "The request could not complete. Check the browser-safe client definition.",
        }),
      )
    }),
  )
}
