import {
  Context,
  Effect,
  Layer,
  Random,
  Schedule,
  Schema,
  Stream,
} from "effect"
import { FetchHttpClient, HttpClient } from "effect/http"
import { type Accessor, type Signal, signal } from "sigil/signal"
import { events } from "sigil/sse"

export const symbols = [
  "EFCT",
  "SGNL",
  "FIBR",
  "LAYR",
  "SCHM",
  "STRM",
  "SCOP",
  "CLCK",
] as const

/** One price change, as the server sends it in each `data:` field. */
export const QuoteUpdate = Schema.Struct({
  symbol: Schema.String,
  price: Schema.Number,
  change: Schema.Number,
})
export type QuoteUpdate = typeof QuoteUpdate.Type

export interface Quote {
  readonly symbol: string
  readonly price: Signal<number>
  readonly change: Signal<number>
}

/**
 * The market. Each quote is its own pair of signals, so an update rewrites
 * two text nodes, not a table. `updates` is where prices come from: the
 * `/api/quotes` server-sent events in the app, a simulation in tests. The
 * connection machine runs it only while it is `Live`.
 */
export class Market extends Context.Service<
  Market,
  {
    readonly quotes: ReadonlyArray<Quote>
    readonly ticks: Accessor<number>
    readonly updates: Stream.Stream<QuoteUpdate>
    readonly apply: (update: QuoteUpdate) => Effect.Effect<void>
    readonly connect: (attempt: number) => Effect.Effect<boolean>
    readonly search: (query: string) => Effect.Effect<ReadonlyArray<string>>
  }
>()("sigil-dashboard/Market") {
  static readonly make = (updates: Stream.Stream<QuoteUpdate>) => {
    const quotes: ReadonlyArray<Quote> = symbols.map((symbol, i) => ({
      symbol,
      price: signal(100 + i * 17),
      change: signal(0),
    }))
    const bySymbol = new Map(quotes.map((quote) => [quote.symbol, quote]))
    const ticks = signal(0)
    return Market.of({
      quotes,
      ticks,
      updates,
      apply: (update) =>
        Effect.sync(() => {
          const quote = bySymbol.get(update.symbol)
          if (quote === undefined) return
          quote.price.set(update.price)
          quote.change.set(update.change)
          ticks.update((n) => n + 1)
        }),
      connect: (attempt) =>
        Effect.sleep(400).pipe(
          Effect.andThen(Random.next),
          Effect.map((r) => attempt > 1 || r > 0.4),
        ),
      search: (query) =>
        Effect.sleep(150 + query.length * 60).pipe(
          Effect.as(
            symbols.filter((s) =>
              s.toLowerCase().includes(query.toLowerCase()),
            ),
          ),
        ),
    })
  }

  /** Prices from the server, over SSE. A malformed event is logged and ends the stream until the next `Live`. */
  static readonly layer = Layer.effect(
    Market,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient
      return Market.make(
        events("/api/quotes", QuoteUpdate).pipe(
          Stream.map((event) => event.data),
          Stream.catchTag("SchemaError", (error) =>
            Stream.fromEffect(
              Effect.logError("bad quote from /api/quotes", error),
            ).pipe(Stream.drain),
          ),
          Stream.provideService(HttpClient.HttpClient, client),
        ),
      )
    }),
  ).pipe(Layer.provide(FetchHttpClient.layer))

  /** Prices made up locally every `everyMs`, for tests. */
  static readonly layerSimulated = (everyMs = 120) =>
    Layer.sync(Market, () =>
      Market.make(
        Stream.fromEffectSchedule(
          randomUpdate(new Map()),
          Schedule.spaced(everyMs),
        ),
      ),
    )
}

/** The next update of a random walk over `symbols`; `prices` holds the walk's state. */
export const randomUpdate = Effect.fnUntraced(function* (
  prices: Map<string, number>,
) {
  const index = yield* Random.nextIntBetween(0, symbols.length - 1)
  const symbol = symbols[index]!
  const change = Math.round(((yield* Random.next) - 0.5) * 400) / 100
  const price =
    Math.round(((prices.get(symbol) ?? 100 + index * 17) + change) * 100) / 100
  prices.set(symbol, price)
  return { symbol, price, change }
})
