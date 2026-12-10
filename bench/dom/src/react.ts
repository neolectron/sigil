import { createElement as e, memo, useReducer } from "react"
import { createRoot } from "react-dom/client"
import { flushSync } from "react-dom"
import { type Bench, labels } from "./data.ts"

interface Row {
  readonly id: number
  readonly label: string
}
interface State {
  readonly rows: ReadonlyArray<Row>
  readonly selected: number
}
type Action = (state: State) => State

const RowView = memo(
  (props: {
    readonly row: Row
    readonly selected: boolean
    readonly dispatch: (a: Action) => void
  }) =>
    e(
      "tr",
      { className: props.selected ? "danger" : "" },
      e("td", { className: "col-md-1" }, props.row.id),
      e(
        "td",
        { className: "col-md-4" },
        e(
          "a",
          {
            onClick: () =>
              props.dispatch((s) => ({ ...s, selected: props.row.id })),
          },
          props.row.label,
        ),
      ),
      e(
        "td",
        { className: "col-md-1" },
        e(
          "a",
          {
            onClick: () =>
              props.dispatch((s) => ({
                ...s,
                rows: s.rows.filter((r) => r.id !== props.row.id),
              })),
          },
          e("span", {
            className: "glyphicon glyphicon-remove",
            "aria-hidden": "true",
          }),
        ),
      ),
      e("td", { className: "col-md-6" }),
    ),
)

/** React 19, keyed rows, memoised; every action is committed with flushSync. */
export const react = (tbody: HTMLElement): Bench => {
  let dispatch: (action: Action) => void = () => {}
  const App = () => {
    const [state, d] = useReducer((s: State, a: Action) => a(s), {
      rows: [],
      selected: 0,
    })
    dispatch = d
    return state.rows.map((row) =>
      e(RowView, {
        key: row.id,
        row,
        selected: row.id === state.selected,
        dispatch: d,
      }),
    )
  }
  const root = createRoot(tbody)
  flushSync(() => root.render(e(App)))
  const act = (action: Action) => flushSync(() => dispatch(action))
  return {
    run: () => act((s) => ({ ...s, rows: labels(1000) })),
    runLots: () => act((s) => ({ ...s, rows: labels(10000) })),
    add: () => act((s) => ({ ...s, rows: [...s.rows, ...labels(1000)] })),
    update: () =>
      act((s) => ({
        ...s,
        rows: s.rows.map((r, i) =>
          i % 10 === 0 ? { ...r, label: `${r.label} !!!` } : r,
        ),
      })),
    clear: () => act((s) => ({ ...s, rows: [] })),
    swap: () =>
      act((s) => {
        if (s.rows.length < 999) return s
        const rows = [...s.rows]
        rows[1] = s.rows[998]!
        rows[998] = s.rows[1]!
        return { ...s, rows }
      }),
    select: (index) => act((s) => ({ ...s, selected: s.rows[index]?.id ?? 0 })),
    remove: (index) =>
      act((s) => ({ ...s, rows: s.rows.filter((_, i) => i !== index) })),
  }
}
