import { assert, it } from "@effect/vitest"
import { Effect } from "effect"
import { TestClock } from "effect/testing"
import { Machine } from "sigil/machine"
import { connection } from "../src/connection.ts"
import { Market } from "../src/Market.ts"

it.effect("the price loop lives exactly as long as the Live state", () =>
  Effect.gen(function* () {
    const market = yield* Market
    const feed = yield* Machine.start(connection, { tickMs: 100 })
    feed.send({ _tag: "Connect" })
    // connect takes 400 ms; a failed first attempt retries after 800 ms and the second always succeeds
    for (let i = 0; i < 20 && !feed.matches("Live"); i++)
      yield* TestClock.adjust(100)
    assert.isTrue(feed.matches("Live"))
    const before = market.ticks()
    yield* TestClock.adjust(1000)
    assert.isAtLeast(market.ticks() - before, 9)
    feed.send({ _tag: "Pause" })
    const paused = market.ticks()
    yield* TestClock.adjust(5000)
    assert.strictEqual(market.ticks(), paused)
    feed.send({ _tag: "Resume" })
    yield* TestClock.adjust(500)
    assert.isAbove(market.ticks(), paused)
    feed.send({ _tag: "Disconnect" })
    assert.strictEqual(feed.state()._tag, "Offline")
  }).pipe(Effect.scoped, Effect.provide(Market.layer)),
)

it("transitions are pure and testable without running anything", () => {
  assert.deepStrictEqual(
    Machine.transition(
      connection,
      { _tag: "Connecting", attempt: 2 },
      { _tag: "Failed" },
      { tickMs: 1 },
    ),
    { _tag: "Retrying", attempt: 2 },
  )
  assert.deepStrictEqual(
    Machine.transition(
      connection,
      { _tag: "Paused" },
      { _tag: "Disconnect" },
      { tickMs: 1 },
    ),
    { _tag: "Offline" },
  )
})
