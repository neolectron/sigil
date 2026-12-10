/** @jsxImportSource @solidjs/web */
/**
 * The granularity page in Solid 2: a header, 1000 static items and a
 * counter, in the same shapes as granularity.sigil.ts. Every component body
 * and every reactive JSX expression that reads state bumps `runs[name]`.
 */
import { render } from "@solidjs/web"
import { type Component, createSignal, createStore, flush, For } from "solid-js"

export const runs: Record<string, number> = {}
const tick = (name: string) => {
  runs[name] = (runs[name] ?? 0) + 1
}

const items = Array.from({ length: 1000 }, (_, i) => `item ${i}`)

const StaticList = (props: { readonly list: ReadonlyArray<string> }) => {
  tick("StaticList")
  return (
    <ul>
      <For each={props.list}>{(item) => <li>{item}</li>}</For>
    </ul>
  )
}

const CounterView = (props: {
  readonly count: number
  readonly onIncrement: () => void
}) => (
  <div>
    <span id="count">{(tick("count text"), props.count)}</span>
    <button id="inc" onClick={() => props.onIncrement()}>
      +
    </button>
  </div>
)

// Nested: the counter owns its count, two components below the page.
const LocalCounter = () => {
  tick("Counter")
  const [count, setCount] = createSignal(0)
  return (
    <CounterView count={count()} onIncrement={() => setCount((n) => n + 1)} />
  )
}
const LocalPanel = () => {
  tick("Panel")
  return (
    <section>
      <LocalCounter />
    </section>
  )
}
const NestedPage = () => {
  tick("Page")
  return (
    <div>
      <header>
        <h1>Title</h1>
      </header>
      <StaticList list={items} />
      <LocalPanel />
    </div>
  )
}

// Lifted: the page owns the count and passes it down two levels as a prop.
interface CountProps {
  readonly count: number
  readonly onIncrement: () => void
}
const PropCounter = (props: CountProps) => {
  tick("Counter")
  return <CounterView count={props.count} onIncrement={props.onIncrement} />
}
const PropPanel = (props: CountProps) => {
  tick("Panel")
  return (
    <section>
      <PropCounter count={props.count} onIncrement={props.onIncrement} />
    </section>
  )
}
const LiftedPage = () => {
  tick("Page")
  const [count, setCount] = createSignal(0)
  return (
    <div>
      <header>
        <h1>Title</h1>
      </header>
      <StaticList list={items} />
      <PropPanel count={count()} onIncrement={() => setCount((n) => n + 1)} />
    </div>
  )
}

// Same: the list and the counter in one component.
const SamePage = () => {
  tick("Page")
  const [count, setCount] = createSignal(0)
  return (
    <div>
      <header>
        <h1>Title</h1>
      </header>
      <ul>
        <For each={items}>{(item) => <li>{item}</li>}</For>
      </ul>
      <CounterView count={count()} onIncrement={() => setCount((n) => n + 1)} />
    </div>
  )
}

// Rows: 1000 child components; the click changes the label of row 500.
// Labels are strings, so the list is index-keyed (`keyed={false}`).
const Row = (props: { readonly label: string }) => {
  tick("Row")
  return <li>{(tick("row text"), props.label)}</li>
}
const RowsPage = () => {
  tick("Page")
  const [labels, setLabels] = createStore([...items])
  return (
    <div>
      <button
        id="inc"
        onClick={() =>
          setLabels((all) => {
            all[500] = `${all[500]}!`
          })
        }
      >
        +
      </button>
      <ul>
        <For each={labels} keyed={false}>
          {(label) => <Row label={label()} />}
        </For>
      </ul>
    </div>
  )
}

// Texts: 10 000 text nodes that can change, for memory per bound text node.
const TextsPage = () => {
  const texts = Array.from({ length: 10_000 }, (_, i) => createSignal(`t${i}`))
  return (
    <div>
      {texts.map(([text]) => (
        <span>{text()}</span>
      ))}
    </div>
  )
}

export const pages: Record<string, Component> = {
  nested: NestedPage,
  lifted: LiftedPage,
  same: SamePage,
  rows: RowsPage,
  texts: TextsPage,
}

export const mount = (container: HTMLElement, variant: string): unknown => {
  const Page = pages[variant]!
  const dispose = render(() => <Page />, container)
  flush()
  return dispose
}
