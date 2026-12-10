import {
  Cause,
  Duration,
  Effect,
  Exit,
  Fiber,
  Option,
  Ref,
  Schema,
  Stream,
} from "effect"
import { Sse } from "effect/encoding"
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http"
import { AsyncResult } from "effect/reactivity"
import { type Accessor, onCleanup, signal } from "../signal/core.ts"

/**
 * Server-sent events, decoded with a Schema, as an Effect Stream or a signal.
 *
 * Built on Effect's `HttpClient` and `Sse` parser rather than the browser's
 * `EventSource`: events are typed, a decode error is a typed failure, the
 * connection is a fiber that the owner interrupts, it runs in Node and in
 * tests, and requests can carry headers. Reconnection follows `EventSource`:
 * after the server closes the stream or a network error, it waits the last
 * `retry:` delay and reconnects with `Last-Event-ID`. A decode error is not
 * retried: the same data would fail again.
 */

export interface ServerEvent<A> {
  /** The `event:` field; `"message"` when the server sent none. */
  readonly event: string
  readonly id: string | undefined
  readonly data: A
}

export interface EventsOptions {
  /** Delay before reconnecting until the server sends `retry:`. Default 1 second. */
  readonly retry?: Duration.Input
  /** Only events with this `event:` name. */
  readonly event?: string
}

/**
 * The events of `url`, forever. Each `data:` field is parsed as JSON, then
 * decoded with `schema`. Effect's `Sse.decode` channel ends the stream on a
 * `retry:` line; by the SSE spec `retry:` only sets the reconnection delay, so
 * this parses with `Sse.makeParser` and keeps the connection open.
 */
export const events = <A, R>(
  url: string,
  schema: Schema.ConstraintDecoder<A, R>,
  options: EventsOptions = {},
): Stream.Stream<
  ServerEvent<A>,
  Schema.SchemaError,
  HttpClient.HttpClient | R
> =>
  Stream.unwrap(
    Effect.gen(function* () {
      const lastId = yield* Ref.make<string | undefined>(undefined)
      const delay = yield* Ref.make(
        Duration.fromInputUnsafe(options.retry ?? "1 second"),
      )
      const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(schema))
      const connection = Stream.unwrap(
        Effect.gen(function* () {
          const id = yield* Ref.get(lastId)
          const request = HttpClientRequest.get(url).pipe(
            HttpClientRequest.setHeader("accept", "text/event-stream"),
            id === undefined
              ? (request) => request
              : HttpClientRequest.setHeader("last-event-id", id),
          )
          let parsed: Array<Sse.AnyEvent> = []
          const parser = Sse.makeParser((event) => parsed.push(event))
          // HttpClientResponse.stream keeps the response open while the body is read.
          return HttpClientResponse.stream(HttpClient.execute(request)).pipe(
            Stream.decodeText,
            Stream.mapEffect((chunk) =>
              Effect.gen(function* () {
                const tooLarge = parser.feed(chunk)
                if (tooLarge !== undefined) return yield* tooLarge
                const batch = parsed
                parsed = []
                const out: Array<ServerEvent<A>> = []
                for (const event of batch) {
                  if (event._tag === "Retry") {
                    yield* Ref.set(delay, event.duration)
                    continue
                  }
                  if (event.id !== undefined) yield* Ref.set(lastId, event.id)
                  if (
                    options.event !== undefined &&
                    event.event !== options.event
                  )
                    continue
                  out.push({
                    event: event.event,
                    id: event.id,
                    data: yield* decode(event.data),
                  })
                }
                return out
              }),
            ),
            Stream.flattenIterable,
          )
        }),
      ).pipe(
        Stream.catchTag(["HttpClientError", "SseError"], (error) =>
          Stream.fromEffect(
            Effect.logDebug("sigil/sse: connection lost, reconnecting", error),
          ).pipe(Stream.drain),
        ),
      )
      const wait = Stream.fromEffect(
        Effect.flatMap(Ref.get(delay), Effect.sleep),
      ).pipe(Stream.drain)
      return Stream.concat(connection, wait).pipe(Stream.forever)
    }),
  )

/**
 * The latest event of `url` as a signal, for the lifetime of the current
 * component; yield it in a component body, which then needs an `HttpClient`.
 * `Initial` (waiting) until the first event, then `Success` with the latest
 * data; a decode error ends the stream as a `Failure`.
 */
export const sse = <A, R>(
  url: string,
  schema: Schema.ConstraintDecoder<A, R>,
  options?: EventsOptions,
): Effect.Effect<
  Accessor<AsyncResult.AsyncResult<A, Schema.SchemaError>>,
  never,
  HttpClient.HttpClient | R
> =>
  Effect.map(Effect.context<HttpClient.HttpClient | R>(), (context) => {
    const value = signal<AsyncResult.AsyncResult<A, Schema.SchemaError>>(
      AsyncResult.initial(true),
    )
    const fiber = Effect.runForkWith(context)(
      Stream.runForEach(events(url, schema, options), (event) =>
        Effect.sync(() => value.set(AsyncResult.success(event.data))),
      ),
    )
    fiber.addObserver((exit) => {
      if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)) {
        value.set(
          AsyncResult.failureWithPrevious(exit.cause, {
            previous: Option.some(value.peek()),
          }),
        )
      }
    })
    onCleanup(() => {
      Effect.runFork(Fiber.interrupt(fiber))
    })
    return value as Accessor<AsyncResult.AsyncResult<A, Schema.SchemaError>>
  })
