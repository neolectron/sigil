import { For, h, renderUnsafe } from "sigil/dom"
import { batch, selector, type Signal, signal } from "sigil/signal"
import { type Bench, labels } from "./data.ts"

interface Row {
  readonly id: number
  readonly label: Signal<string>
}

/** The same table with sigil's builder: one signal per label, a keyed For. */
export const sigil = (tbody: HTMLElement): Bench => {
  const rows = signal<ReadonlyArray<Row>>([])
  const selected = signal(0)
  const isSelected = selector(selected)
  const make = (count: number) =>
    labels(count).map((data) => ({ id: data.id, label: signal(data.label) }))
  const remove = (index: number) =>
    rows.update((all) => all.filter((_, i) => i !== index))
  const select = (index: number) => selected.set(rows.peek()[index]?.id ?? 0)
  renderUnsafe(
    For({
      each: rows,
      children: (row) =>
        h.tr(
          { class: () => (isSelected(row.id) ? "danger" : "") },
          h.td({ class: "col-md-1" }, String(row.id)),
          h.td(
            { class: "col-md-4" },
            h.a({ onClick: () => selected.set(row.id) }, row.label),
          ),
          h.td(
            { class: "col-md-1" },
            h.a(
              { onClick: () => remove(rows.peek().indexOf(row)) },
              h.span({
                class: "glyphicon glyphicon-remove",
                "aria-hidden": "true",
              }),
            ),
          ),
          h.td({ class: "col-md-6" }),
        ),
    }),
    tbody,
  )
  return {
    run: () => rows.set(make(1000)),
    runLots: () => rows.set(make(10000)),
    add: () => rows.update((all) => [...all, ...make(1000)]),
    update: () =>
      batch(() => {
        const all = rows.peek()
        for (let i = 0; i < all.length; i += 10)
          all[i]!.label.update((label) => `${label} !!!`)
      }),
    clear: () => rows.set([]),
    swap: () =>
      rows.update((all) => {
        if (all.length < 999) return all
        const next = [...all]
        next[1] = all[998]!
        next[998] = all[1]!
        return next
      }),
    select,
    remove,
  }
}
