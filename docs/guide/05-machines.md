# Machines

Component behaviour lives in a **machine**, separate from markup, as in zag-js. States are a tagged union;
**state effects** and `after` timers run while their state is active and are interrupted when it is left.

```ts snippets/machines.test.ts
const timer = Machine.make<State, Event>()({
  id: "timer",
  props: (input: { readonly limitMs?: number }) => ({
    limitMs: input.limitMs ?? 1000,
  }),
  initial: () => ({ _tag: "Idle" }),
  states: {
    Idle: { on: { Start: () => ({ _tag: "Running", startedAt: 0 }) } },
    Running: {
      effects: [() => Effect.logInfo("ticking").pipe(Effect.forever)],
      after: [
        { delay: ({ props }) => props.limitMs, to: () => ({ _tag: "Idle" }) },
      ],
      on: { Stop: () => ({ _tag: "Idle" }) },
    },
  },
})
```

A **transition** is pure, so most behaviour is tested without running anything:

```ts snippets/machines.test.ts
    Machine.transition(
      timer,
      { _tag: "Idle" },
      { _tag: "Start" },
      { limitMs: 1 },
    ),
```

An **actor** is a running machine. `Machine.start` ties it to a Scope; delays are tested with `TestClock`:

```ts snippets/machines.test.ts
const actor = yield * Machine.start(timer, { limitMs: 500 })
actor.send({ _tag: "Start" })
yield * TestClock.adjust(499)
assert.isTrue(actor.matches("Running"))
```

## connect and bind

`connect` reads a **handle** and returns the component's API: one function per **part** that returns its
props. The **anatomy** stamps `data-component` and `data-part`; `actor.elements` gives stable ids.

```ts snippets/machines.test.ts
const parts = Machine.anatomy("timer", ["root", "toggle"])

const connect = (
  timer: Machine.Handle<State, Event, { readonly limitMs: number }>,
) => ({
  root: () => ({ ...parts.root, "data-state": timer.state()._tag }),
  toggle: () => ({
    ...parts.toggle,
    id: timer.actor.elements.id("toggle"),
    "aria-pressed": timer.matches("Running") ? "true" : "false",
    onClick: () =>
      timer.send({ _tag: timer.matches("Running") ? "Stop" : "Start" }),
  }),
})
```

`useMachine` starts an actor under the current owner and returns a handle; `bind` spreads part props:

```ts snippets/machines.test.ts
const api = connect(useMachine(timer, {}))
return h.div({ bind: api.root }, h.button({ bind: api.toggle }, "toggle"))
```

The same `connect` works in React and effect/ui, which make `state()` reactive their own way
([adapters](07-adapters.md)). `@sigil/kit` ships `Dialog` and `Tabs` built like this.
