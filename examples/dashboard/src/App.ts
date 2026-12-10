import { Context, Effect } from "effect"
import { AsyncResult } from "effect/reactivity"
import { component, For, h, Show } from "sigil/dom"
import { useMachine } from "sigil/machine"
import {
  fork,
  onCleanup,
  readContext,
  resource,
  ServicesKey,
  signal,
  watch,
} from "sigil/signal"
import { connection } from "./connection.ts"
import { Market, type Quote } from "./Market.ts"

const useMarket = () =>
  Context.get(readContext(ServicesKey) as Context.Context<Market>, Market)

/** Two text bindings per row; the row itself is built once. */
const QuoteRow = (quote: Quote) =>
  h.tr(
    h.th({ scope: "row" }, quote.symbol),
    h.td({ class: "num" }, () => quote.price().toFixed(2)),
    h.td(
      {
        class: () =>
          `num ${quote.change() > 0 ? "up" : quote.change() < 0 ? "down" : ""}`,
      },
      () =>
        (quote.change() > 0 ? "▲ " : quote.change() < 0 ? "▼ " : "") +
        Math.abs(quote.change()).toFixed(2),
    ),
  )

const Feed = component(() => {
  const market = useMarket()
  const feed = useMachine(connection, {})
  const status = () => feed.state()._tag
  const writes = signal(0)
  return h.section(
    { class: "card" },
    h.header(
      h.h2("Feed"),
      h.span({ class: () => `badge ${status().toLowerCase()}` }, () => {
        const state = feed.state()
        return "attempt" in state
          ? `${state._tag} (attempt ${state.attempt})`
          : state._tag
      }),
    ),
    h.div(
      { class: "actions" },
      Show({
        when: () => feed.matches("Offline", "Retrying"),
        children: h.button(
          { onClick: () => feed.send({ _tag: "Connect" }) },
          "Connect",
        ),
      }),
      Show({
        when: () => feed.matches("Live"),
        children: h.button(
          { onClick: () => feed.send({ _tag: "Pause" }) },
          "Pause",
        ),
      }),
      Show({
        when: () => feed.matches("Paused"),
        children: h.button(
          { onClick: () => feed.send({ _tag: "Resume" }) },
          "Resume",
        ),
      }),
      Show({
        when: () => !feed.matches("Offline"),
        children: h.button(
          { onClick: () => feed.send({ _tag: "Disconnect" }) },
          "Disconnect",
        ),
      }),
    ),
    h.table(
      {
        ref: (table) => {
          const observer = new MutationObserver((records) =>
            writes.update((n) => n + records.length),
          )
          observer.observe(table, {
            subtree: true,
            characterData: true,
            childList: true,
            attributes: true,
          })
          onCleanup(() => observer.disconnect())
        },
      },
      h.thead(h.tr(h.th("Symbol"), h.th("Price"), h.th("Change"))),
      h.tbody(For({ each: () => market.quotes, children: QuoteRow })),
    ),
    h.p(
      { class: "muted" },
      () =>
        `${market.ticks()} ticks · ${writes()} DOM mutations (text and class only)`,
    ),
  )
})

/**
 * Type-ahead: the query is debounced by a fiber forked in a watcher, so the
 * next keystroke reruns the watcher and interrupts the pending sleep, and `resource` interrupts a superseded search. The counter
 * shows how many searches were cancelled instead of racing.
 */
const Search = component(() => {
  const market = useMarket()
  const input = signal("")
  const query = signal("")
  const cancelled = signal(0)
  watch(() => {
    const value = input()
    fork(
      Effect.sleep(200).pipe(
        Effect.andThen(Effect.sync(() => query.set(value))),
      ),
    )
  })
  const results = resource(query, (q) =>
    market
      .search(q)
      .pipe(
        Effect.onInterrupt(() =>
          Effect.sync(() => cancelled.update((n) => n + 1)),
        ),
      ),
  )
  return h.section(
    { class: "card" },
    h.header(h.h2("Search symbols")),
    h.input({
      placeholder: "Type fast…",
      value: input,
      onInput: (event) => input.set(event.currentTarget.value),
    }),
    h.p({ class: "muted" }, () => {
      const result = results()
      return `${result.waiting ? "searching… " : ""}${cancelled()} superseded searches interrupted`
    }),
    h.ul({ class: "results" }, () =>
      AsyncResult.match(results(), {
        onInitial: () => h.li({ class: "muted" }, "…"),
        onFailure: () => h.li("failed"),
        onSuccess: ({ value }) =>
          value.length === 0
            ? h.li({ class: "muted" }, "no match")
            : value.map((symbol) => h.li(symbol)),
      }),
    ),
  )
})

export const App = component(() =>
  h.main(
    h.h1("sigil dashboard"),
    h.div({ class: "grid" }, Feed(undefined), Search(undefined)),
  ),
)
