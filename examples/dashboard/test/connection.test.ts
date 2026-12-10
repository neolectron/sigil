import { assert, it } from "@effect/vitest"
import { Effect } from "effect"
import { Machine, simulate } from "effect-machine"
import { TestClock } from "effect/testing"
import { ConnectionEvent, connection } from "../src/connection.ts"
import { Market } from "../src/Market.ts"

it.effect("the price stream lives exactly as long as the Live state", () =>
  Effect.gen(function* () {
    const market = yield* Market
    const feed = yield* Machine.spawn(connection)
    yield* feed.start
    yield* feed.send(ConnectionEvent.Connect)
    // connect takes 400 ms; a failed first attempt retries after 800 ms and the second always succeeds
    for (let i = 0; i < 20 && !feed.client.matches("Live"); i++)
      yield* TestClock.adjust(100)
    assert.isTrue(feed.client.matches("Live"))
    const before = market.ticks()
    yield* TestClock.adjust(1000)
    assert.isAtLeast(market.ticks() - before, 9)
    yield* feed.send(ConnectionEvent.Pause)
    const paused = market.ticks()
    yield* TestClock.adjust(5000)
    assert.strictEqual(market.ticks(), paused)
    yield* feed.send(ConnectionEvent.Resume)
    yield* TestClock.adjust(500)
    assert.isAbove(market.ticks(), paused)
    yield* feed.call(ConnectionEvent.Disconnect)
    assert.strictEqual(feed.client.getSnapshot()._tag, "Offline")
    yield* feed.stop
  }).pipe(Effect.provide(Market.layerSimulated(100))),
)

it.effect("transition paths are checked without running any work", () =>
  Effect.gen(function* () {
    const result = yield* simulate(connection, [
      ConnectionEvent.Connect,
      ConnectionEvent.Failed,
      ConnectionEvent.Retry,
      ConnectionEvent.Disconnect,
    ])
    assert.deepStrictEqual(
      result.states.map((state) => state._tag),
      ["Offline", "Connecting", "Retrying", "Connecting", "Offline"],
    )
  }).pipe(Effect.provide(Market.layerSimulated(100))),
)
