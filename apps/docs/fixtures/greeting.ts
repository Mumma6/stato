/**
 * A small module combining a plain function with an Effect operation.
 * Importing this module defines functions without running them.
 * @since 0.0.0
 */

import { Effect, String } from "effect"

/**
 * Format a greeting using a trimmed name.
 * Read the [verified examples guide](/guides/verified-examples/).
 *
 * @example
 * ```ts import.meta.vitest name="formats a greeting"
 * import { greet } from "./greeting.js"
 * greet("  Stato  ") // => "Hello, Stato!"
 * ```
 * @since 0.0.0
 */
// #region greeting
export const greet = (name: string): string => {
  return `Hello, ${String.trim(name)}!`
}
// #endregion greeting

/**
 * The same greeting as a lazy Effect, with no external service dependency.
 *
 * @example
 * ```ts import.meta.vitest name="runs the greeting Effect"
 * import { Effect } from "effect"
 * import { greetEffect } from "./greeting.js"
 * Effect.runSync(greetEffect("Stato")) // => "Hello, Stato!"
 * ```
 * @since 0.0.0
 */
export const greetEffect = Effect.fn("example.greet")(function* (name: string) {
  return yield* Effect.succeed(greet(name))
})
