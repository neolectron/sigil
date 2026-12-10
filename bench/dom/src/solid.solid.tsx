/** @jsxImportSource @solidjs/web */
import { render } from "@solidjs/web"
import {
  type Accessor,
  createProjection,
  createSignal,
  flush,
  For,
  type Setter,
} from "solid-js"
import { type Bench, labels } from "./data.ts"

interface Row {
  readonly id: number
  readonly label: Accessor<string>
  readonly setLabel: Setter<string>
}

/**
 * Solid 2, compiled by vite-plugin-solid: one signal per label, a keyed
 * `<For>`, and selection as a projection (Solid 2's `createSelector`).
 * Solid applies writes on a microtask; each operation calls `flush()` so the
 * DOM is updated when it returns, like sigil and React's `flushSync`.
 */
export const solid = (tbody: HTMLElement): Bench => {
  const [rows, setRows] = createSignal<ReadonlyArray<Row>>([])
  const [selected, setSelected] = createSignal(0)
  const make = (count: number) =>
    labels(count).map((data) => {
      const [label, setLabel] = createSignal(data.label)
      return { id: data.id, label, setLabel }
    })
  const remove = (row: Row) => setRows((all) => all.filter((r) => r !== row))
  render(() => {
    let previous = 0
    const selection = createProjection<Record<number, boolean>>((draft) => {
      const id = selected()
      delete draft[previous]
      draft[id] = true
      previous = id
    }, {})
    return (
      <For each={rows()}>
        {(row) => (
          <tr class={{ danger: selection[row.id] === true }}>
            <td class="col-md-1">{row.id}</td>
            <td class="col-md-4">
              <a onClick={() => setSelected(row.id)}>{row.label()}</a>
            </td>
            <td class="col-md-1">
              <a onClick={() => remove(row)}>
                <span class="glyphicon glyphicon-remove" aria-hidden="true" />
              </a>
            </td>
            <td class="col-md-6" />
          </tr>
        )}
      </For>
    )
  }, tbody)
  const act = (write: () => void) => {
    write()
    flush()
  }
  return {
    run: () => act(() => setRows(make(1000))),
    runLots: () => act(() => setRows(make(10000))),
    add: () => act(() => setRows((all) => [...all, ...make(1000)])),
    update: () =>
      act(() => {
        const all = rows()
        for (let i = 0; i < all.length; i += 10)
          all[i]!.setLabel((label) => `${label} !!!`)
      }),
    clear: () => act(() => setRows([])),
    swap: () =>
      act(() =>
        setRows((all) => {
          if (all.length < 999) return all
          const next = [...all]
          next[1] = all[998]!
          next[998] = all[1]!
          return next
        }),
      ),
    select: (index) => act(() => setSelected(rows()[index]?.id ?? 0)),
    remove: (index) => {
      const row = rows()[index]
      if (row !== undefined) act(() => remove(row))
    },
  }
}
