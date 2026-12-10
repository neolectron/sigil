import { Duration, Effect, Fiber, Schedule, Schema } from "effect"
import { Sse } from "effect/encoding"
import type { Connect, Plugin } from "vite"
import { QuoteUpdate, randomUpdate } from "./Market.ts"

/**
 * `/api/quotes`: a server-sent event stream of price updates, served by the
 * Vite dev and preview servers. One random walk per connection; event ids
 * count up and resume from `Last-Event-ID` after a reconnect.
 */
const encode = Schema.encodeEffect(Schema.fromJsonString(QuoteUpdate))

const quotes: Connect.NextHandleFunction = (request, response, next) => {
  if (request.url !== "/api/quotes") return next()
  response.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
  })
  const lastId = Number(request.headers["last-event-id"] ?? 0)
  response.write(
    Sse.encoder.write(
      new Sse.Retry({ duration: Duration.seconds(1), lastEventId: undefined }),
    ),
  )
  const prices = new Map<string, number>()
  let id = Number.isFinite(lastId) ? lastId : 0
  const fiber = Effect.runFork(
    randomUpdate(prices).pipe(
      Effect.flatMap(encode),
      Effect.tap((data) =>
        Effect.sync(() =>
          response.write(
            Sse.encoder.write({
              _tag: "Event",
              event: "message",
              id: String(++id),
              data,
            }),
          ),
        ),
      ),
      Effect.repeat(Schedule.spaced(150)),
    ),
  )
  request.on("close", () => Effect.runFork(Fiber.interrupt(fiber)))
}

export const quotesServer = (): Plugin => ({
  name: "sigil-dashboard-quotes",
  configureServer: (server) => {
    server.middlewares.use(quotes)
  },
  configurePreviewServer: (server) => {
    server.middlewares.use(quotes)
  },
})
