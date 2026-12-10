# `@sigil/react`: the kit's machines inside React

`@sigil/react` ([source](../../packages/react/src/index.ts), ~150 lines) lets React draw sigil state and the
kit's machines. The [example](../../examples/react-kit/src/App.tsx) uses the same `Dialog` and `Tabs`
machines as the sigil DOM example, unchanged.

## How it works

| Export                    | Mechanism                                                                                                                                                 |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SigilProvider`           | React context holding a `Context.Context` of Effect services; machine effects run with it (default `Context.empty()`).                                    |
| `useSignal(accessor)`     | `useSyncExternalStore`. `subscribe` opens a sigil `root` with a `watch` that stores the latest value and calls `notify`; `dispose` unsubscribes.          |
| `useMachine(machine, in)` | `Machine.startSync` once per mount (lazily in a ref), state through `useSyncExternalStore(service.subscribe, service.state)`, returns a `Machine.Handle`. |
| `normalizeProps(bag)`     | Renames `tabindex`/`class`/`for`/`readonly` to React's names and drops `undefined`.                                                                       |

`Machine.Handle` is the renderer-neutral seam: sigil's own `useMachine` backs `state` with a signal, React
backs it with the uSES snapshot. `Dialog.connect` and `Tabs.connect` do not know which.

```tsx
/** @jsxImportSource react */
const DeleteDialog = () => {
  const dialog = Dialog.connect(
    useMachine(Dialog.machine, { autoCloseMs: 10_000 }),
  )
  const clicks = useSignal(clicksSignal) // a sigil signal shared with non-React code
  return (
    <>
      <button {...normalizeProps(dialog.trigger())}>Delete ({clicks})</button>
      <div {...normalizeProps(dialog.content())}>
        <h2 {...normalizeProps(dialog.title())}>Delete account?</h2>
        <button {...normalizeProps(dialog.closeTrigger())}>Cancel</button>
      </div>
    </>
  )
}
```

Escape, outside click, the focus trap, focus return and the auto-close timer are all state effects of the
machine (document listeners and fibers in the `Open` state's Scope). React only renders the bags.

## React vs sigil's DOM renderer

- **Re-render granularity.** sigil patches exactly the attributes whose accessor changed (`bind={api.trigger}`
  is a watcher per bag). In React any machine transition re-renders the whole component that called
  `useMachine`, and every `connect` bag is rebuilt; React's diff then finds the two attributes that changed.
  Bags are called (`api.trigger()`), not passed as accessors. Split components to scope re-renders.
- **Tearing.** uSES gives a consistent snapshot per render, so concurrent rendering cannot show two
  values of the same signal. The cost: updates from these stores are always synchronous (no transitions,
  no time-slicing). sigil itself is synchronous and glitch-free, so nothing is lost relative to it.
- **Snapshot identity.** `getSnapshot` must return the same reference while nothing changed. `useSignal`
  caches the value the watcher last saw instead of calling the accessor, so an accessor returning a fresh
  object per call does not loop. Machine state is already stable: `service.state()` only changes on commit.
- **StrictMode.** Dev mode mounts, unmounts and remounts effects. `useMachine` starts the machine in render
  (the handle must exist for the first render: ids, state), stops it in the layout-effect cleanup and, when
  the effect re-runs on a stopped instance, starts a new one and forces a re-render. Visible effect in
  dev: a `defaultOpen` dialog calls `onOpenChange(true, false, true)`. Ids come from `useId()`, so the
  restarted instance keeps the same DOM ids (and SSR ids would match).
- **Controlled props.** `input` is shallow-compared in a layout effect and pushed with
  `service.setProps(machine.props(input))`; the machine's `sync` decides the new state. An inline
  `onOpenChange` makes the compare fail every render, which is harmless (`sync` returns `undefined`).
- **Prop naming.** The kit emits DOM attribute names (`tabindex`, `aria-*`, `hidden`, `onClick`). React
  needs `tabIndex`/`className`/`htmlFor`/`readOnly`; `aria-*`, `data-*`, `hidden`, `role`, `id` pass
  through. Typing: `NormalizedProps<T>` is `HTMLAttributes<T>` plus `type`/`htmlFor`/`readOnly`, so the
  result spreads on any element (`AllHTMLAttributes` failed on `<button>` because its `type` is a string).
- **Event objects.** `Tabs.connect`'s `onKeyDown` is typed with the DOM `KeyboardEvent`; React passes a
  synthetic event. It works because the handler only reads `key` and calls `preventDefault`, but the type
  is a lie at the boundary (hidden by `normalizeProps` taking `object`).
- **Focus timing.** `Open.entry` yields once, then focuses inside `content`. That works in React because a
  click is a discrete event: the uSES update commits synchronously before the fiber resumes, so `content`
  is no longer `hidden`. Escape comes from a document listener (not a React event); the exit only focuses
  the trigger, which is always visible, so it does not depend on React's commit timing.

## JSX pragma

The repo sets `jsxImportSource: "@sigil/jsx"` globally. Every React file starts with
`/** @jsxImportSource react */`. That pragma works for tsc, for Vite/oxc (the example's `vite.config.ts`
also sets `importSource: "react"`), and for vitest even though its config says `@sigil/jsx`: the per-file
pragma wins in all three (the tests render real React elements; the bundle contains
`react.transitional.element`).

## Lessons

1. The `Handle` interface was enough: no kit change was needed. A renderer only has to make `state()`
   current at the time `connect` runs.
2. Machines whose `startSync` runs effects immediately clash with React's "render is pure" rule. The ref
   trick works in React 19 (the StrictMode double render reuses refs) but a machine whose `start` were split
   into `create` (pure: ids, initial state) and `run` (effects) would let the adapter start effects only in
   a layout effect, with no dev double-start. That is a candidate core change in `machine.ts`.
3. `connect` returning accessors fits sigil; for React a plain object would be simpler. Calling `api.x()`
   in render is the small tax for sharing one `connect`.
4. A typed event in a bag (`KeyboardEvent`) leaks the DOM into the renderer-neutral layer. A kit-level
   event shape (`{ key, preventDefault }`) would type-check for every renderer.
