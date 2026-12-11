import { assert, it } from "@effect/vitest"
import { Effect, Exit, Schema, Scope, Stream } from "effect"
import { HttpClient, HttpClientResponse } from "effect/http"
import { AsyncResult } from "effect/reactivity"
import { TestClock } from "effect/testing"
import { component, h, render } from "sigil/dom"
import { events, sse } from "sigil/sse"

const Price = Schema.Struct({ symbol: Schema.String, price: Schema.Number })

interface Connection {
  readonly headers: Record<string, string>
  readonly push: (text: string) => void
  readonly close: () => void
  aborted: boolean
}

/** An HttpClient whose responses are text/event-stream bodies the test writes to. */
const fakeServer = (status = 200) => {
  const connections: Array<Connection> = []
  const client = HttpClient.make((request, _url, abort) =>
    Effect.sync(() => {
      let controller!: ReadableStreamDefaultController<Uint8Array>
      const body = new ReadableStream<Uint8Array>({
        start: (c) => {
          controller = c
        },
      })
      const connection: Connection = {
        headers: { ...request.headers },
        push: (text) => controller.enqueue(new TextEncoder().encode(text)),
        close: () => controller.close(),
        aborted: false,
      }
      abort.addEventListener("abort", () => {
        connection.aborted = true
      })
      connections.push(connection)
      return HttpClientResponse.fromWeb(
        request,
        new Response(body, {
          status,
          headers: { "content-type": "text/event-stream" },
        }),
      )
    }),
  )
  return { connections, client }
}

/** Opens the stream once, when built; only the text binding reads it. */
const LivePrice = component(() =>
  Effect.map(sse("/prices", Price), (price) =>
    h.p(() => {
      const result = price()
      return AsyncResult.isSuccess(result)
        ? result.value.price.toFixed(2)
        : result._tag === "Failure"
          ? "Failure"
          : "connecting"
    }),
  ),
)

const tick = (symbol: string, price: number, id: number) =>
  `id: ${id}\ndata: ${JSON.stringify({ symbol, price })}\n\n`

it.live("an event updates one text node and nothing else", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const server = fakeServer()
      const container = document.createElement("div")
      yield* render(
        h.main(
          h.h1("Prices"),
          h.ul(Array.from({ length: 50 }, (_, i) => h.li(`static row ${i}`))),
          LivePrice(),
        ),
        container,
      ).pipe(Effect.provideService(HttpClient.HttpClient, server.client))
      yield* Effect.sleep(5)
      const text = container.querySelector("p")!.firstChild!
      const records: Array<MutationRecord> = []
      const observer = new MutationObserver((list) => records.push(...list))
      observer.observe(container, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
      })

      server.connections[0]!.push(tick("EFCT", 101.5, 1))
      yield* Effect.sleep(5)
      server.connections[0]!.push(tick("EFCT", 102.25, 2))
      yield* Effect.sleep(5)
      records.push(...observer.takeRecords())

      assert.strictEqual(container.querySelector("p")!.textContent, "102.25")
      assert.strictEqual(container.querySelector("p")!.firstChild, text)
      assert.deepStrictEqual(
        records.map((record) => [record.type, record.target]),
        [
          ["characterData", text],
          ["characterData", text],
        ],
      )
    }),
  ),
)

it.effect(
  "reconnects with Last-Event-ID after the server closes, honouring retry:",
  () =>
    Effect.gen(function* () {
      const server = fakeServer()
      const seen: Array<number> = []
      yield* Stream.runForEach(events("/prices", Price), (event) =>
        Effect.sync(() => seen.push(event.data.price)),
      ).pipe(
        Effect.provideService(HttpClient.HttpClient, server.client),
        Effect.forkScoped,
      )
      yield* TestClock.adjust(0)
      server.connections[0]!.push("retry: 3000\n\n" + tick("EFCT", 1, 7))
      server.connections[0]!.close()
      yield* TestClock.adjust(2999)
      assert.strictEqual(server.connections.length, 1)
      yield* TestClock.adjust(1001)
      assert.strictEqual(server.connections.length, 2)
      assert.strictEqual(server.connections[1]!.headers["last-event-id"], "7")
      server.connections[1]!.push(tick("EFCT", 2, 8))
      yield* TestClock.adjust(0)
      assert.deepStrictEqual(seen, [1, 2])
    }).pipe(Effect.scoped),
)

it.live("a decode error is a typed failure, not retried", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const server = fakeServer()
      const container = document.createElement("div")
      yield* render(LivePrice(), container).pipe(
        Effect.provideService(HttpClient.HttpClient, server.client),
      )
      yield* Effect.sleep(5)
      server.connections[0]!.push(`data: {"symbol": 1}\n\n`)
      yield* Effect.sleep(5)
      assert.strictEqual(container.textContent, "Failure")
      yield* Effect.sleep(1100)
      assert.strictEqual(server.connections.length, 1)
    }),
  ),
)

it.live("removing the view closes the connection", () =>
  Effect.gen(function* () {
    const server = fakeServer()
    const scope = yield* Scope.make()
    yield* render(LivePrice(), document.createElement("div")).pipe(
      Effect.provideService(HttpClient.HttpClient, server.client),
      Scope.provide(scope),
    )
    yield* Effect.sleep(5)
    assert.isFalse(server.connections[0]!.aborted)
    yield* Scope.close(scope, Exit.void)
    yield* Effect.sleep(5)
    assert.isTrue(server.connections[0]!.aborted)
  }),
)

it.effect("a server error is retried with a growing delay", () =>
  Effect.gen(function* () {
    const server = fakeServer(503)
    yield* Stream.runDrain(events("/prices", Price)).pipe(
      Effect.provideService(HttpClient.HttpClient, server.client),
      Effect.forkScoped,
    )
    let closed = 0
    const closeEach = Effect.sync(() => {
      for (; closed < server.connections.length; closed++)
        server.connections[closed]!.close()
    })
    yield* TestClock.adjust(0)
    yield* closeEach
    assert.strictEqual(server.connections.length, 1)
    yield* TestClock.adjust(1000)
    yield* closeEach
    assert.strictEqual(server.connections.length, 2)
    yield* TestClock.adjust(1000)
    yield* closeEach
    assert.strictEqual(server.connections.length, 2)
    yield* TestClock.adjust(1000)
    assert.strictEqual(server.connections.length, 3)
  }).pipe(Effect.scoped),
)
