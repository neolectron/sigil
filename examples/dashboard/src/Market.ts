import { Context, Effect, Layer, Random } from "effect"
import { type Accessor, type Signal, signal } from "sigil/signal"

export interface Quote {
  readonly symbol: string
  readonly price: Signal<number>
  readonly change: Signal<number>
}

/**
 * A fake market feed. Each quote is its own pair of signals, so a tick
 * rewrites two text nodes, not a table. `tick` is an Effect: the connection
 * machine runs it only while it is `Live`.
 */
export class Market extends Context.Service<
  Market,
  {
    readonly quotes: ReadonlyArray<Quote>
    readonly ticks: Accessor<number>
    readonly tick: Effect.Effect<void>
    readonly connect: (attempt: number) => Effect.Effect<boolean>
    readonly search: (query: string) => Effect.Effect<ReadonlyArray<string>>
  }
>()("sigil-dashboard/Market") {
  static readonly layer = Layer.sync(Market, () => {
    const symbols = [
      "EFCT",
      "SGNL",
      "FIBR",
      "LAYR",
      "SCHM",
      "STRM",
      "SCOP",
      "CLCK",
    ]
    const quotes: ReadonlyArray<Quote> = symbols.map((symbol, i) => ({
      symbol,
      price: signal(100 + i * 17),
      change: signal(0),
    }))
    const ticks = signal(0)
    return Market.of({
      quotes,
      ticks,
      tick: Effect.gen(function* () {
        const quote =
          quotes[yield* Random.nextIntBetween(0, quotes.length - 1)]!
        const delta = Math.round(((yield* Random.next) - 0.5) * 400) / 100
        quote.price.update((p) => Math.round((p + delta) * 100) / 100)
        quote.change.set(delta)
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
  })
}
