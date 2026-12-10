import { Effect, Schema, Scope } from "effect"
import { UiSchema } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { type Bench, labels } from "./data.ts"

const Row = Schema.Struct({ id: Schema.Number, label: Schema.String })
type Row = typeof Row.Type

const TableMessage = UiSchema.TaggedEnum({
  ClickedRun: { count: Schema.Number },
  ClickedAdd: {},
  ClickedUpdate: {},
  ClickedClear: {},
  ClickedSwap: {},
  ClickedRow: { id: Schema.Number },
  ClickedRemove: { id: Schema.Number },
})

// The guide's pattern for big lists (`h.lazy` in View.ts): a row is built
// again only when its data or its selection changes.
const RowView = (
  h: Html.H<typeof TableMessage.Type>,
  row: Row,
  selected: boolean,
) =>
  h.tr
    .key(String(row.id))
    .class(selected ? "danger" : "")
    .children(
      h.td.class("col-md-1").children(String(row.id)),
      h.td
        .class("col-md-4")
        .children(
          h.a
            .on("click", TableMessage.ClickedRow({ id: row.id }))
            .children(row.label),
        ),
      h.td
        .class("col-md-1")
        .children(
          h.a
            .on("click", TableMessage.ClickedRemove({ id: row.id }))
            .children(
              h.span
                .class("glyphicon glyphicon-remove")
                .attr("aria-hidden", "true"),
            ),
        ),
      h.td.class("col-md-6"),
    )

const Table = Html.component({
  name: "Table",
  model: Schema.Struct({ rows: Schema.Array(Row), selected: Schema.Number }),
  message: TableMessage,
}).make({
  init: () => ({ rows: [], selected: 0 }),
  update: {
    ClickedRun: ($, { count }) => $.evolve({ rows: () => labels(count) }),
    ClickedAdd: ($) => $.evolve({ rows: (rows) => [...rows, ...labels(1000)] }),
    ClickedUpdate: ($) =>
      $.evolve({
        rows: (rows) =>
          rows.map((row, i) =>
            i % 10 === 0 ? { ...row, label: `${row.label} !!!` } : row,
          ),
      }),
    ClickedClear: ($) => $.evolve({ rows: [] }),
    ClickedSwap: ($) =>
      $.evolve({
        rows: (rows) => {
          if (rows.length < 999) return rows
          const next = [...rows]
          next[1] = rows[998]!
          next[998] = rows[1]!
          return next
        },
      }),
    ClickedRow: ($, { id }) => $.evolve({ selected: id }),
    ClickedRemove: ($, { id }) =>
      $.evolve({ rows: (rows) => rows.filter((row) => row.id !== id) }),
  },
  view: (h, model) =>
    h.tbody
      .id("tbody")
      .children(
        model.rows.map((row) =>
          h.lazy(RowView, row, row.id === model.selected),
        ),
      ),
})

// The root renders the `tbody` itself, so it replaces the page's. Each call
// sends one message; effect/ui renders on a microtask, so the returned
// promise settles after the DOM is updated.
export const effectui = (tbody: HTMLElement): Promise<Bench> => {
  const table = tbody.parentElement!
  tbody.remove()
  return Effect.runPromise(
    BrowserHost.mountEffect(Table, {}, table).pipe(
      Scope.provide(Scope.makeUnsafe()),
      Effect.map((root) => {
        const send = (message: typeof TableMessage.Type) => {
          root.send(message)
          return Promise.resolve()
        }
        const rowId = (index: number) => root.model()?.rows[index]?.id ?? 0
        return {
          run: () => send(TableMessage.ClickedRun({ count: 1000 })),
          runLots: () => send(TableMessage.ClickedRun({ count: 10_000 })),
          add: () => send(TableMessage.ClickedAdd()),
          update: () => send(TableMessage.ClickedUpdate()),
          clear: () => send(TableMessage.ClickedClear()),
          swap: () => send(TableMessage.ClickedSwap()),
          select: (index: number) =>
            send(TableMessage.ClickedRow({ id: rowId(index) })),
          remove: (index: number) =>
            send(TableMessage.ClickedRemove({ id: rowId(index) })),
        }
      }),
    ),
  )
}
