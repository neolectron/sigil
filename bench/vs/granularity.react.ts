/**
 * The granularity page in React 19, the idiomatic baseline: components that
 * take props are wrapped in `memo` and callbacks in `useCallback`, so a
 * parent render skips children whose props did not change. `same-lazy` keeps
 * the list in `useMemo`, React's analogue of effect/ui's `h.lazy`. Every
 * component body (and the `useMemo` factory) bumps `runs[name]`.
 */
import {
  createElement as e,
  memo,
  type ReactNode,
  useCallback,
  useMemo,
  useState,
} from "react"
import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"

export const runs: Record<string, number> = {}
const tick = (name: string) => {
  runs[name] = (runs[name] ?? 0) + 1
}

const items = Array.from({ length: 1000 }, (_, i) => `item ${i}`)

const listOf = (list: ReadonlyArray<string>) =>
  e(
    "ul",
    null,
    list.map((item) => e("li", { key: item }, item)),
  )

const StaticList = memo((props: { readonly list: ReadonlyArray<string> }) => {
  tick("StaticList")
  return listOf(props.list)
})

const counterView = (count: number, onIncrement: () => void) =>
  e(
    "div",
    null,
    e("span", { id: "count" }, count),
    e("button", { id: "inc", onClick: onIncrement }, "+"),
  )

const header = () => e("header", null, e("h1", null, "Title"))

// Nested: the counter owns its count, two components below the page.
const LocalCounter = memo(() => {
  tick("Counter")
  const [count, setCount] = useState(0)
  return counterView(count, () => setCount((n) => n + 1))
})
const LocalPanel = memo(() => {
  tick("Panel")
  return e("section", null, e(LocalCounter))
})
const NestedPage = () => {
  tick("Page")
  return e("div", null, header(), e(StaticList, { list: items }), e(LocalPanel))
}

// Lifted: the page owns the count and passes it down two levels as a prop.
interface CountProps {
  readonly count: number
  readonly onIncrement: () => void
}
const PropCounter = memo((props: CountProps) => {
  tick("Counter")
  return counterView(props.count, props.onIncrement)
})
const PropPanel = memo((props: CountProps) => {
  tick("Panel")
  return e("section", null, e(PropCounter, props))
})
const LiftedPage = () => {
  tick("Page")
  const [count, setCount] = useState(0)
  const onIncrement = useCallback(() => setCount((n) => n + 1), [])
  return e(
    "div",
    null,
    header(),
    e(StaticList, { list: items }),
    e(PropPanel, { count, onIncrement }),
  )
}

// Same: the list and the counter in one component; `same-lazy` memoises the list.
const SamePage = () => {
  tick("Page")
  const [count, setCount] = useState(0)
  tick("StaticList")
  return e(
    "div",
    null,
    header(),
    listOf(items),
    counterView(count, () => setCount((n) => n + 1)),
  )
}
const SameLazyPage = () => {
  tick("Page")
  const [count, setCount] = useState(0)
  const list = useMemo(() => {
    tick("StaticList")
    return listOf(items)
  }, [])
  return e(
    "div",
    null,
    header(),
    list,
    counterView(count, () => setCount((n) => n + 1)),
  )
}

// Rows: 1000 child components; the click changes the label of row 500.
const Row = memo((props: { readonly label: string }) => {
  tick("Row")
  return e("li", null, props.label)
})
const RowsPage = () => {
  tick("Page")
  const [labels, setLabels] = useState(items)
  return e(
    "div",
    null,
    e(
      "button",
      {
        id: "inc",
        onClick: () =>
          setLabels((all) => all.map((l, i) => (i === 500 ? `${l}!` : l))),
      },
      "+",
    ),
    e(
      "ul",
      null,
      labels.map((label, i) => e(Row, { key: i, label })),
    ),
  )
}

// Texts: 10 000 text nodes that can change, for memory per bound text node.
const TextsPage = () => {
  const [texts] = useState(() =>
    Array.from({ length: 10_000 }, (_, i) => `t${i}`),
  )
  return e(
    "div",
    null,
    texts.map((text, i) => e("span", { key: i }, text)),
  )
}

export const pages: Record<string, () => ReactNode> = {
  nested: NestedPage,
  lifted: LiftedPage,
  same: SamePage,
  "same-lazy": SameLazyPage,
  rows: RowsPage,
  texts: TextsPage,
}

export const mount = (container: HTMLElement, variant: string): unknown => {
  const root = createRoot(container)
  flushSync(() => root.render(e(pages[variant]!)))
  return root
}
