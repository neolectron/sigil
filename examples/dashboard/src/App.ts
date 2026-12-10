import { css } from "@sigil/design"
import { Effect } from "effect"
import { AsyncResult } from "effect/reactivity"
import { component, For, h, Show } from "sigil/dom"
import { useMachine } from "sigil/machine"
import { onCleanup, resource, signal } from "sigil/signal"
import { ConnectionEvent, connection } from "./connection.ts"
import { Market, type Quote } from "./Market.ts"

const cell = {
  textAlign: "left",
  paddingBlock: "xs",
  paddingInline: "sm",
  borderBottomWidth: "hairline",
  borderBottomStyle: "solid",
  borderBottomColor: "line",
} as const

const field = {
  backgroundColor: "surface",
  color: "text",
  borderWidth: "hairline",
  borderStyle: "solid",
  borderColor: "edge",
  borderRadius: "md",
} as const

const badge = {
  fontSize: "caption",
  paddingBlock: "xs",
  paddingInline: "sm",
  borderRadius: "full",
} as const

const styles = {
  page: css.class({
    maxWidth: "page",
    marginInline: "auto",
    marginBlock: "xl",
    paddingInline: "lg",
  }),
  title: css.class({ fontWeight: "light" }),
  grid: css.class({
    display: "grid",
    gap: "lg",
    md: { gridTemplateColumns: "wideNarrow" },
  }),
  card: css.class({
    backgroundColor: "panel",
    borderWidth: "hairline",
    borderStyle: "solid",
    borderColor: "line",
    borderRadius: "lg",
    padding: "lg",
  }),
  cardHeader: css.class({
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  }),
  cardTitle: css.class({ fontSize: "body", margin: 0 }),
  actions: css.class({ display: "flex", gap: "sm", marginBlock: "md" }),
  button: css.class(field, {
    backgroundColor: "control",
    paddingBlock: "xs",
    paddingInline: "md",
    cursor: "pointer",
    _hover: { borderColor: "muted" },
  }),
  table: css.class({
    width: "full",
    borderCollapse: "collapse",
    fontVariantNumeric: "tabular",
  }),
  cell: css.class(cell),
  num: css.class(cell, { textAlign: "right" }),
  up: css.class(cell, { textAlign: "right", color: "up" }),
  down: css.class(cell, { textAlign: "right", color: "down" }),
  muted: css.class({ color: "muted", fontSize: "small" }),
  search: css.class(field, {
    width: "full",
    boxSizing: "border-box",
    padding: "sm",
    marginTop: "md",
  }),
  results: css.class({ listStyle: "none", padding: 0 }),
}

/** One class per connection state, picked by a reactive `class` binding. */
const badges = {
  Offline: css.class(badge, { backgroundColor: "edge" }),
  Connecting: css.class(badge, { backgroundColor: "info" }),
  Retrying: css.class(badge, { backgroundColor: "error" }),
  Live: css.class(badge, { backgroundColor: "ok" }),
  Paused: css.class(badge, { backgroundColor: "warn" }),
}

/** Two text bindings per row; the row itself is built once. */
const QuoteRow = (quote: Quote) =>
  h.tr(
    h.th({ scope: "row", class: styles.cell }, quote.symbol),
    h.td({ class: styles.num }, () => quote.price().toFixed(2)),
    h.td(
      {
        class: () =>
          quote.change() > 0
            ? styles.up
            : quote.change() < 0
              ? styles.down
              : styles.num,
      },
      () =>
        (quote.change() > 0 ? "▲ " : quote.change() < 0 ? "▼ " : "") +
        Math.abs(quote.change()).toFixed(2),
    ),
  )

const Feed = component(() =>
  Effect.gen(function* () {
    const market = yield* Market
    const feed = yield* useMachine(connection, { name: "feed" })
    const status = () => feed.state()._tag
    const writes = signal(0)
    return h.section(
      { class: styles.card },
      h.header(
        { class: styles.cardHeader },
        h.h2({ class: styles.cardTitle }, "Feed"),
        h.span({ class: () => badges[status()] }, () => {
          const state = feed.state()
          return "attempt" in state
            ? `${state._tag} (attempt ${state.attempt})`
            : state._tag
        }),
      ),
      h.div(
        { class: styles.actions },
        Show({
          when: () => feed.matches("Offline", "Retrying"),
          children: h.button(
            {
              class: styles.button,
              onClick: () => feed.send(ConnectionEvent.Connect),
            },
            "Connect",
          ),
        }),
        Show({
          when: () => feed.matches("Live"),
          children: h.button(
            {
              class: styles.button,
              onClick: () => feed.send(ConnectionEvent.Pause),
            },
            "Pause",
          ),
        }),
        Show({
          when: () => feed.matches("Paused"),
          children: h.button(
            {
              class: styles.button,
              onClick: () => feed.send(ConnectionEvent.Resume),
            },
            "Resume",
          ),
        }),
        Show({
          when: () => !feed.matches("Offline"),
          children: h.button(
            {
              class: styles.button,
              onClick: () => feed.send(ConnectionEvent.Disconnect),
            },
            "Disconnect",
          ),
        }),
      ),
      h.table(
        {
          class: styles.table,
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
        h.thead(
          h.tr(
            h.th({ class: styles.cell }, "Symbol"),
            h.th({ class: styles.num }, "Price"),
            h.th({ class: styles.num }, "Change"),
          ),
        ),
        h.tbody(For({ each: () => market.quotes, children: QuoteRow })),
      ),
      h.p(
        { class: styles.muted },
        () =>
          `${market.ticks()} ticks · ${writes()} DOM mutations (text and class only)`,
      ),
    )
  }),
)

/**
 * Type-ahead: the query is debounced by a `resource` keyed on the input, so
 * the next keystroke interrupts the pending sleep, and a second `resource`
 * interrupts a superseded search. The counter
 * shows how many searches were cancelled instead of racing.
 */
const Search = component(() =>
  Effect.gen(function* () {
    const market = yield* Market
    const input = signal("")
    const query = signal("")
    const cancelled = signal(0)
    yield* resource(input, (value) =>
      Effect.sleep(200).pipe(
        Effect.andThen(Effect.sync(() => query.set(value))),
      ),
    )
    const results = yield* resource(query, (q) =>
      market
        .search(q)
        .pipe(
          Effect.onInterrupt(() =>
            Effect.sync(() => cancelled.update((n) => n + 1)),
          ),
        ),
    )
    return h.section(
      { class: styles.card },
      h.header(
        { class: styles.cardHeader },
        h.h2({ class: styles.cardTitle }, "Search symbols"),
      ),
      h.input({
        class: styles.search,
        placeholder: "Type fast…",
        value: input,
        onInput: (event) => input.set(event.currentTarget.value),
      }),
      h.p({ class: styles.muted }, () => {
        const result = results()
        return `${result.waiting ? "searching… " : ""}${cancelled()} superseded searches interrupted`
      }),
      h.ul({ class: styles.results }, () =>
        AsyncResult.match(results(), {
          onInitial: () => h.li({ class: styles.muted }, "…"),
          onFailure: () => h.li("failed"),
          onSuccess: ({ value }) =>
            value.length === 0
              ? h.li({ class: styles.muted }, "no match")
              : value.map((symbol) => h.li(symbol)),
        }),
      ),
    )
  }),
)

export const App = component(() =>
  h.main(
    { class: styles.page },
    h.h1({ class: styles.title }, "sigil dashboard"),
    h.div({ class: styles.grid }, Feed(), Search()),
  ),
)
