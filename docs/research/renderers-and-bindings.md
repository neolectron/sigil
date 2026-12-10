# Renderers as ports, view syntax without JSX, and bindings to other frameworks

Research for making sigil's rendering a port/adapter: the signal graph, machines and router stay
renderer-free, and a **host** (DOM, terminal, native, string for SSR) plus a **view syntax** (builder,
optional JSX) plug in. Also: how to expose sigil state to React and Effect UI.

Certainty tags: **(src)** read in source during this research (path given), **(mem)** from memory /
documentation, not re-read, **(inf)** my inference. Sources were read from
`~/.references/effect-v4/packages/effect/src/ui` (effect 4.2), `/tmp/claude-1000/eui/repo/packages`
(ui-opentui, ui-native), `~/.references/tim-smart/effect-atom`, and raw GitHub files saved in
`/tmp/claude-1000/research/raw/` (dom-expressions `universal.js`/`.d.ts`, Vue `runtime-core/renderer.ts`
and `runtime-dom/nodeOps.ts`, `react-reconciler/README.md`, Preact `index.d.ts`, zag `normalize-props`,
XState `useSelector`/`fromActorRef`). Versions checked on npm on 2026-12-10.

## 0. Where sigil is today

[`dom/render.ts`](../../packages/sigil/src/dom/render.ts) talks to `document` directly in five places:
`nodes` (text nodes), `region` (comment markers + `DocumentFragment`), `setProp` (attributes, listeners,
`style`, property keys), `element` (`createElement`/`createElementNS`) and `For` (comment ranges,
`insertBefore`). Everything else — owners, `watch`, `untrack`, `root`, context, Effect services — is
already host-free (src). [`dom/jsx-runtime.ts`](../../packages/sigil/src/dom/jsx-runtime.ts) is a
49-line adapter from `jsx(type, props)` to `element`/`component` (src). So the port is small: lift those
DOM calls into a host record and make `View` produce `Node` of the host's type.

Two DOM-specific habits matter for other hosts:

1. **Comment markers** delimit regions and `For` rows. A terminal or native tree has no comments. Solid
   universal and Effect UI both avoid needing them (see §1). Use an empty text node as anchor, or compute
   ranges from what the region rendered last (Effect UI's approach).
2. **`DocumentFragment`** is used so a region can update before attachment. Hosts without fragments need a
   detached-parent concept or a "pending children" list in the region itself.

## 1. How others make the renderer pluggable

### 1.1 Host contracts side by side

| Framework                                  | Entry point                                  | Required host ops                                                                                                                                                       | Optional ops / capabilities                                                                                                                                                                                                    | Who owns events                                                | Reactivity pluggable too?                                       | Cert. |
| ------------------------------------------ | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- | --------------------------------------------------------------- | ----- |
| **Solid** `solid-js/universal`             | `createRenderer(options)`                    | **10**: `createElement`, `createTextNode`, `replaceText`, `isTextNode`, `setProperty(node,name,value,prev)`, `insertNode(parent,node,anchor?)`, `removeNode`, `getParentNode`, `getFirstChild`, `getNextSibling` | none                                                                                                                                                                                                                           | host, via `setProperty("onX", fn)`                             | **yes**: imports `root, effect, memo, createComponent, untrack, mergeProps` from `rxcore` | src   |
| **Vue 3** `@vue/runtime-core`              | `createRenderer(RendererOptions)`            | **10**: `patchProp(el,key,prev,next,ns)`, `insert(el,parent,anchor)`, `remove`, `createElement(type,ns)`, `createText`, `createComment`, `setText`, `setElementText`, `parentNode`, `nextSibling` | `querySelector`, `setScopeId`, `cloneNode`, `insertStaticContent` (template hoisting)                                                                                                                                        | host, inside `patchProp`                                       | no (`@vue/reactivity` fixed)                                    | src   |
| **React** `react-reconciler`               | `Reconciler(hostConfig)`                     | **~25 core + ~12 mutation**: `createInstance`, `createTextInstance`, `appendInitialChild`, `finalizeInitialChildren`, `shouldSetTextContent`, host context ×2, `prepareForCommit`/`resetAfterCommit`, scheduling, priorities, `appendChild`, `insertBefore`, `removeChild`, `commitUpdate`, `commitTextUpdate`, hide/unhide… | persistence mode (immutable trees, used by Fabric), hydration methods, suspensey commits                                                                                                                                      | host                                                           | no                                                              | src (README) |
| **Preact**                                 | `options` hooks (`vnode`, `diffed`, `unmount`, `debounceRendering`, `requestAnimationFrame`) | **none**: always diffs DOM-shaped objects; other targets fake the DOM (`undom`, `preact-render-to-string`)                                                         | —                                                                                                                                                                                                                              | DOM                                                            | no                                                              | src (`index.d.ts:305-318`) + mem |
| **Effect UI** `Renderer.Host<Node>`        | `Renderer.layer(host)` → a `Renderer` service | **11**: `createElement(tag,props,parent?)`, `createText`, `setText`, `setAttr(node,name,value,prev?)`, `setProp`, `insertBefore(parent,node,ref?)`, `remove`, `parentOf`, `nextOf`, `setEvents(node,handlers,dispatch,options)` + data `elements`, `controlled`, `runsMounts` | `commit`, `head`, `hydration{firstChild,inspect,getAttr,adoptProp}`, `visible`, `fits`, `removeChildren`, `events{connect,listen}` (delegation), `viewTransition`, `unmounting`, `normalizeAttrs`, `hot` | **host**, handlers stored as opaque data; host calls `dispatch` | no (TEA + VDOM per component)                                    | src (`Renderer.ts:234-345`) |
| **Lit** `lit-html`                         | `render(value, container)`                   | none: DOM-only (`<template>` + `TreeWalker`); SSR is a separate package (`@lit-labs/ssr`) that re-implements part rendering to strings                              | —                                                                                                                                                                                                                              | DOM                                                            | no                                                              | mem   |
| **Ink** (8.0.0)                            | react-reconciler host config                 | reconciler host over its own `DOMElement` tree, Yoga layout, renders a string frame per commit                                                                         | —                                                                                                                                                                                                                              | host (stdin)                                                   | no                                                              | npm deps + mem |
| **OpenTUI** (0.9.17)                       | `@opentui/core` renderables; bindings `@opentui/solid` (inlines dom-expressions `createRenderer`, `index.js:229`), `@opentui/react` (react-reconciler 0.33) | — (it *is* the host)                                                                                                                                                   | —                                                                                                                                                                                                                              | core renderables                                               | —                                                               | src (tarball) + npm |

Notes on the Effect UI hosts (src):

- `BrowserHost.makeHost` (`html/BrowserHost.ts:208`) forwards `createElement(tag, props, parent)` to the
  DOM; `html/Html.ts` is the **vocabulary** (tags, typed builders) and the host only names it in
  `elements`.
- `OpenTuiHost.makeHost` (`ui-opentui/src/OpenTuiHost.ts:458-907`, 1.1k lines): `elements: ["opentui"]`,
  `runsMounts: true`, a `commit()` that asks OpenTUI for one frame per flush. Its vocabulary
  (`OpenTui.ts:713-916`) splits tags into `layoutTags` (`box`, `scrollbox`), `textParents`
  (`text`, `span`, `b`, …) and `voidTags` (`input`, `select`, …).
- `NativeHost.make` (`ui-native/src/NativeHost.ts:191-410`): **React Native's Fabric without React**:
  drives `global.nativeFabricUIManager.createNode/cloneNode/completeRoot`. Fabric trees are persistent
  (a committed node never changes), so the host clones on write and commits a new root in `commit()`;
  `controlled: new Set(["value"])`. This proves a mutation-style host interface can sit over an
  immutable native tree if `commit` exists.
- The contract states the renderer "never inserts by index and never relies on comment nodes: a child's
  node range is computed from its rendered tree" (`Renderer.ts:140`).

### 1.2 The minimal common denominator

Strip the optional parts and everyone converges on the same ~10 operations (src: Solid, Vue, Effect UI):

```ts
interface Host<Node, Element extends Node = Node> {
  createElement(tag: string, parent?: Element): Element      // parent → namespace (svg) / context
  createText(text: string): Node
  setText(node: Node, text: string): void
  setProp(el: Element, key: string, next: unknown, prev: unknown): void // attrs, props, style, events
  insert(parent: Element, node: Node, anchor: Node | undefined): void   // insertBefore; undefined = append
  remove(node: Node): void
  parentOf(node: Node): Element | undefined
  nextOf(node: Node): Node | undefined
  commit?(): void                                             // batch hosts: terminal frame, Fabric root
}
```

Design points the survey settles:

| Question                    | Solid universal                    | Vue                                     | Effect UI                                                    | Takeaway for sigil                                                     |
| --------------------------- | ---------------------------------- | --------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Region anchors              | `insertNode(parent,node,anchor)`, empty text nodes as placeholders | `createComment` required (fragments use two anchors) | none; ranges recomputed from last rendered tree             | anchor = `createText("")`; no comment op in the contract               |
| `prev` value in setProp     | yes                                | yes                                     | yes for attrs (`previous`)                                    | pass `prev`; hosts that diff (Fabric, terminal style) need it          |
| Attr vs prop split          | one `setProperty`                  | one `patchProp`                         | `setAttr` (string) + `setProp` (unknown)                     | one `setProp`; the DOM host decides attr vs property (sigil already does) |
| Events                      | through `setProperty`              | through `patchProp`                     | stored as data, `dispatch`, optional delegation              | through `setProp`, plus optional `delegate` capability later           |
| Batching                    | none                               | none (scheduler is in core)             | `commit()` per flush                                         | `commit?()` called when sigil's outermost flush ends                   |
| Hydration                   | separate `hydrate` in `solid-js/web` only | `createHydrationFunctions` in core (DOM-shaped) | optional `hydration` capability on the host                  | optional `hydration` capability, Effect UI shape                       |
| Namespaces                  | n/a                                | `namespace` arg                         | `parent` arg + `fits(parent,node)`                           | `parent` arg                                                           |

**SSR**: none of the fine-grained hosts render to a string through the host contract. Solid uses a separate
compiled `ssr()` path, Lit a separate package, Vue a separate `server-renderer` (mem). Effect UI renders
`ServerNode`s through `internal/serverHost.ts` (a Host whose nodes are plain objects) and serialises them
(src: `Renderer.ts:416` `ServerNode`, `internal/serverHost.ts`). For sigil the cheapest SSR is the same
trick: a ~60-line `StringHost` whose nodes are `{tag, attrs, children}` objects, rendered once with
watchers disposed after the first run (inf).

## 2. View syntax without JSX

| Syntax                         | Example                                                          | Reactive slots               | Children typing                          | Perf notes                                                           | Tooling                                   | Cert. |
| ------------------------------ | ---------------------------------------------------------------- | ---------------------------- | ---------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------- | ----- |
| JSX (sigil today)              | `<ul class={cls}>{items}</ul>`                                    | function props/children      | **no** (§3)                              | no compiler: every element is a call                                 | best (TSX in every editor, formatters)    | src   |
| Hyperscript `h(tag, props, …c)` | `h("ul", { class: cls }, items)`                                 | same as JSX                  | possible per-tag overloads, rarely done  | same as JSX runtime                                                  | none needed; props object autocompletes   | mem   |
| Mithril `m("ul.list", …)`       | `m("li.item", text)`                                             | VDOM redraw                  | no (selector strings)                    | VDOM                                                                 | selector strings untyped                  | mem   |
| VanJS `van.tags`                | `const {ul, li} = van.tags; ul({class: cls}, li("a"))`           | state objects, `() =>` children | no (all tags return `Element`)          | 1 kB, direct DOM                                                     | typed props via `lib.dom` map             | mem   |
| **Effect UI builder**          | `h.ul.class("x").on("click", Msg.A()).children(h.li.children("a"))` | Model re-render (TEA)         | **yes, per vocabulary class**: `VoidElement` has no `children`; OpenTUI `LayoutElement.children` rejects text at compile time (`NoTextInput`, `OpenTui.ts:625-660`); child **requirements `R` propagate** through `.children` (`View.ts:435-500`) | one object per element per render (VDOM)                            | plain TS; method chains autocomplete      | src   |
| ArrowJS / lit-html / uhtml / `@solidjs/html` | `` html`<ul class=${() => cls()}>${items}</ul>` ``    | `${() => …}` holes            | **no**: holes are `unknown`, tag names are strings in a string | best without a compiler: template parsed once, `cloneNode` per instance | needs lit-plugin / editor extensions for HTML-in-TS highlighting; no tag checking out of the box | mem |
| Elm / Lustre element functions | `ul [ class "x" ] [ li [] [ text "a" ] ]`                        | TEA                          | no (`Html msg` is one type)              | VDOM                                                                 | strong in ML languages                    | mem   |
| ScalaTags / Kotlin `kotlinx.html` | `ul(cls := "x", li("a"))` / `ul { li { +"a" } }`             | n/a / n/a                    | **kotlinx.html: yes**: `UL.li` is an extension on `UL`, so `li` is only callable inside `ul {}`; ScalaTags: no (any `Frag`) | string / DOM                                                        | IDE completion of allowed children        | mem   |
| `typed-html` / `@kitajs/html`  | JSX to strings                                                   | none (SSR strings)           | no (JSX limits apply; they type attributes only) | fast string concatenation                                      | TSX                                       | mem   |
| purescript-halogen             | `HH.ul_ [ HH.li_ [ HH.text "a" ] ]`                               | component re-render          | no (`HTML w i` is one type, element-agnostic) | VDOM                                                           | PureScript                                | mem   |

Observations:

- Tagged templates are the only syntax with a real perf edge without a compiler (one parse, `cloneNode`),
  but they lose **all** type checking of structure and props, which is the opposite of what the user wants.
- Builders cost one closure/object per element on creation, the same as sigil's JSX runtime today. With
  fine-grained bindings, creation happens once per mounted element, so the cost is creation-only (inf).
- The builder is also where **Effect-specific typing** lives: Effect UI carries each child's service
  requirements `R` up to the component (`View.WithRequirements`), something a JSX expression (always
  `JSX.Element`) cannot carry (src).
- A chain needs a terminator to distinguish "builder still being configured" from "finished view". Effect
  UI made the builder itself a valid child (`View.ts:11-14`), so `h.br` works with no call (src).

## 3. JSX typing limits, precisely

What TypeScript checks for `<ul>{a}{b}</ul>` (mem, confirmed against the issue tracker on 2026-12-10):

1. **Every JSX expression has one type.** `<li/>`, `<div/>` and `<MyComp/>` all have type `JSX.Element`
   (TS asks the namespace, not the factory). So `children: ReactElement<LiProps>[]` accepts a `<div/>`:
   the element's tag is not in its type.
2. `JSX.ElementChildrenAttribute` only says *which prop* receives children (`children`). The children
   are then checked against that prop's type, but since each child is `JSX.Element`, only shapes like
   "string vs element", "exactly one child" or "a function child" can be enforced.
3. **TS 5.1 `JSX.ElementType`** ([#51328](https://github.com/microsoft/TypeScript/issues/51328), closed
   2023-04) decoupled *what may appear as a tag* (so async components, components returning strings are
   allowed). It does **not** change the *result* type of an expression: still `JSX.Element`.
4. [#14729 "Type JSX elements based on createElement function"](https://github.com/microsoft/TypeScript/issues/14729):
   **open** (state_reason `reopened`), labels *Suggestion, In Discussion*, opened 2017-03, 160 👍.
   This is the one that would let `<li/>` have type `View<"li">`.
5. [#21699 "Decouple jsx element type from jsx factory return type and sfc return type"](https://github.com/microsoft/TypeScript/issues/21699):
   **open**, labels *Suggestion, Breaking Change, Effort: Moderate*, 380 👍, 123 comments. #51328 shipped
   part of it (the tag side); the expression-type side is still missing.

So "JSX can't type its own children elements" is exact: content models such as `ul > li`,
`select > option`, `table > tr > td`, `p` only phrasing content, `button` no interactive content, are
inexpressible in TSX today. Kotlin's receiver-scoped DSL does it; TS can do it with builders.

### 3.1 What a builder can type instead (checked)

Sketch type-checked with sigil's own compiler (TypeScript 7.0.2 / tsgo, `--strict`), four
`@ts-expect-error` lines all fire, so each bad case is rejected (src: scratch file, not committed):

```ts
interface View<T extends string> { readonly [ViewTag]: T }           // branded by root tag
type Child<T extends string> = View<T> | Accessor<View<T> | null> | ReadonlyArray<Child<T>> | null | false
interface ContentModel { ul: "li"; ol: "li"; select: "option" | "optgroup"; tr: "td" | "th"
                         p: Phrasing; span: Phrasing; option: "#text"; div: string /* flow: anything */ }
interface Builder<T extends keyof ContentModel> extends View<T> {
  class(v: string | Accessor<string>): Builder<T>
  on(ev: string, f: (e: Event) => void): Builder<T>
  children(...c: ReadonlyArray<Child<ContentModel[T]> | ("#text" extends ContentModel[T] ? string | Accessor<string> : never)>): View<T>
}
declare const For: <A, T extends string>(each: Accessor<ReadonlyArray<A>>, f: (a: A) => View<T>) => View<T>

h.ul.children(h.li.children("a"), For(items, (n) => h.li.children(n.title)))   // ok: For<"li">
h.p.children("hi ", h.b.children("bold"))                                       // ok
h.ul.children(h.div)            // error: View<"div"> not assignable to Child<"li">
h.ul.children("text")           // error: ul has no text content
h.p.children(h.div.children("")) // error: div is not phrasing content
h.select.children(h.li)         // error
const Item = (s: string) => h.li.children(s); h.ol.children(Item("a"))           // ok: components keep their root tag
```

Consequences and limits (inf):

- **Components carry their root tag** in their return type (`View<"li">`). A component returning a fragment
  of several roots is `View<"li" | "#text">`; `Show`/`For`/regions propagate the union of their branches.
  `Show(when, a, b)` where `a: View<"li">` and `b: View<"div">` is `View<"li"|"div">` and is rejected in `ul`,
  which is the correct HTML answer.
- **Custom elements and slot-like components** (a `Card` usable anywhere) return `View<"div">` and are
  checked as flow content. Allow an escape hatch `View<string>` (opaque), assignable everywhere `string`
  is allowed (flow), so incremental strictness is possible.
- Keep the content model **coarse**: the HTML spec's categories (flow, phrasing, interactive, list item,
  table parts) are ~8 unions; modelling `<a>` transparency or "no `<a>` inside `<a>`" needs an extra
  type parameter (an ancestor context) and is not worth it for a PoC.
- Each host brings **its own content model**: OpenTUI's `box` rejects text, `text` accepts only inline
  modifiers (src: `OpenTui.ts:713-760`); a native host's `Text` takes only strings and nested `Text`.
  The `ContentModel` interface is therefore part of the host's *vocabulary*, like Effect UI's
  `View.Vocabulary<Elements>` (src: `OpenTui.ts:902`).
- Error messages from deep conditional types are noisy. Effect UI keeps them readable by using **classes
  per category** with overloaded `children` (`LayoutElement`, `TextElement`, `VoidElement`) instead of one
  big conditional (src). Prefer that layout.

Prior art for content-model typing: kotlinx.html (receiver scopes, yes), Effect UI OpenTUI vocabulary (text
vs no-text vs void, yes), typed-html / @kitajs/html / ScalaTags / Halogen / elm-html (attributes only,
children untyped) (mem except Effect UI).

## 4. Bindings: behaviour libraries ↔ renderers

### 4.1 Patterns

| Library                      | Store contract                                         | React                                                                                     | Solid                                                             | Vue                                                       | Tearing / glitches                                           | Cert. |
| ---------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------ | ----- |
| **effect-atom**              | `registry.subscribe(atom, f)`, `registry.get(atom)`, `registry.mount(atom)` | `useSyncExternalStore(subscribe, snapshot, getServerSnapshot)`; one cached store per (registry, atom) in a `WeakMap` so `subscribe` identity is stable; selector = `Atom.map(atom, f)` memoised (`atom-react/src/Hooks.ts:23-98`) | `createSignal(registry.get(atom))` + `onCleanup(registry.subscribe(atom, set))` (`atom-solid/src/Hooks.ts:53-59`) | `shallowRef` + `watchEffect` re-subscribing when the atom ref changes (`atom-vue/src/index.ts:77-90`) | React: uSES guarantees no tearing; Solid/Vue: glitches of the source pass through (Atom is not glitch-free without `Atom.batch`, see comparison.md §2) | src |
| **XState v5**                | `actor.subscribe({next,error})`, `actor.getSnapshot()` | `useSelector(actor, selector, compare)` = `useSyncExternalStoreWithSelector` (shim), `getSnapshot` throws on error status (`xstate-react/src/useSelector.ts`) | `fromActorRef`: snapshot copied into a store with `createImmutable` (reconciled, so only changed paths notify) (`xstate-solid/src/fromActorRef.ts`) | `useActor`/`useSelector` with `shallowRef` (mem) | selector + `compare` avoid re-renders; immutable snapshots make `getSnapshot` stable | src |
| **zag-js**                   | machine with `bindable` state, `connect(service, normalizeProps)` returns prop bags | `useMachine` re-implemented per framework (React: `useRef` + `useBindable` + `flushSync` for synchronous transitions, `react/src/machine.ts:29-143,374`) | `normalizeProps`: renames (`onChange→onInput`, `className→class`, `htmlFor→for`), hyphenates style, `children` string → `textContent` (`solid/src/normalize-props.ts`) | similar normaliser | n/a: the framework owns state | src |
| zag `createNormalizer`       | `Proxy` whose every key (`button`, `input`, `element`) returns the same normaliser; the *types* come from each framework's `JSX.IntrinsicElements` (`types/src/prop-types.ts:55-79`) | identity function | renaming | renaming | — | src |
| **Effect UI**                | Atoms via `UiAtom.share(atom, {name, schema})` as a component *read* (re-render on change, writes via silent Command) (`UiAtom.ts:1-30,130`); foreign widgets via `Mount.make(name, {args}, (node, args, changes) => …)` on an element's `onMount`, args as a `Stream` (`Mount.ts:1-30`); external event sources via `Subscription.make/direct` (`Subscription.ts:194,275`) | **none**: no React interop in `effect/ui` (grep for `React`/`useSyncExternalStore` finds only RN docs) | none | none | renders once per microtask flush, so reads are consistent | src |

Rules that emerge:

1. **React needs three things:** a `subscribe(onChange) → unsubscribe` with stable identity, a
   `getSnapshot()` that returns the *same reference* while nothing changed (else infinite loop), and a
   `getServerSnapshot()` for SSR. `useSyncExternalStore` then renders all components from one snapshot per
   render (no tearing in concurrent mode) at the cost of de-opting transitions to sync for that store (mem).
2. **Selectors belong to the binding**, not the store: XState uses `useSyncExternalStoreWithSelector` with
   `compare`; effect-atom derives a mapped atom. With signals, a `computed` *is* the selector, and it
   already caches by reference (inf).
3. **Fine-grained hosts adapt by mirroring into their own primitive** (Solid `createSignal`, Vue
   `shallowRef`) and disposing on their owner's cleanup. That is exactly what sigil's `useMachine` does in
   the other direction (`dom/machine.ts:50-52`, src).
4. **Prop bags need a per-renderer normaliser** (zag). sigil's `connect` output is DOM-flavoured
   (`onClick`, `aria-*`, `hidden`); a React binding renames little (`class` → `className`, `for` →
   `htmlFor`, string `style` → object; mem), a terminal host needs a different part vocabulary
   altogether (inf). Put the normaliser in the host vocabulary, not in `connect`.

### 4.2 Sketches for sigil (inf; shaped after the src above)

**sigil state in React** — the signal graph is pull-based and caches, so `getSnapshot` is `untrack(read)`:

```ts
export const useSignal = <A>(read: Accessor<A>): A => {
  const store = React.useMemo(() => ({
    subscribe: (notify: () => void) => root((dispose) => { watch(() => { read(); notify() }); return dispose }),
    get: () => untrack(read),
  }), [read])
  return React.useSyncExternalStore(store.subscribe, store.get, store.get)
}
// machines: no signal needed; sigil/machine is already a store
export const useMachineReact = (m, input) => {
  const handle = React.useMemo(() => Machine.startUnsafe(m, input, services), [m])   // + stop in an effect
  const state = React.useSyncExternalStore(handle.service.subscribe, handle.service.state, handle.service.state)
  return { state, send: handle.service.send }
}
```

Watch for: the first `watch` run calls `notify` once (skip it), and `computed` must return the previous
reference when its value is equal, or React loops. `connect` bags for React should be built in render
from `state` (React re-renders anyway), not as accessors.

**sigil inside an Effect UI app** — an island through `Mount` (src for the API, inf for the use):

```ts
const SigilIsland = Mount.make("SigilIsland", { args: { id: Schema.Number } }, (el: HTMLElement, args, changes) =>
  Effect.gen(function* () {
    const id = signal(args.id)
    const dispose = renderUnsafe(NotePanel({ id }), el, yield* Effect.context())
    yield* Effect.addFinalizer(() => Effect.sync(dispose))
    yield* Stream.runForEach(changes, (a) => Effect.sync(() => id.set(a.id)))
    return Component.noop
  }).pipe(Effect.scoped))
// view: h.div.onMount(SigilIsland({ id: model.id }))
```

**Effect UI hosts driving sigil** — Effect UI's `Host<Node>` is a superset of §1.2's minimal host
(`createElement`, `createText`, `setText`, `setAttr`/`setProp`, `insertBefore`, `remove`, `parentOf`,
`nextOf`, `commit`). An adapter `fromEffectUiHost(host): sigil.Host<Node>` would let sigil render into
`BrowserHost`, `OpenTuiHost` and `NativeHost` (Fabric) unchanged (inf). Friction: those hosts want events
as data through `setEvents(node, handlers, dispatch, options)` (src `Renderer.ts:260`); sigil passes its
handler functions as the opaque handler values and a `dispatch` that calls them. `runsMounts` and the
vocabulary name (`elements: ["opentui"]`) must be honoured; `OpenTuiHost.makeHost` needs a live OpenTUI
renderer, `NativeHost.make` a Fabric `UIManager`.

### 4.3 What a sigil binding layer would contain

| Binding            | Direction                | Mechanism                                             | Size (est.) |
| ------------------ | ------------------------ | ----------------------------------------------------- | ----------- |
| `@sigil/react`     | sigil state → React      | `useSignal`, `useComputed`, `useMachine` on uSES; `normalizeProps` for `connect` bags | ~80 lines |
| `@sigil/effect-ui` | sigil island in Effect UI | `Mount` factory above; `UiAtom`-like `share(signal)` if needed | ~60 lines |
| `@sigil/host-effect-ui` | Effect UI hosts → sigil renderer | adapter from `Renderer.Host<Node>` to sigil's `Host` | ~100 lines |
| `@sigil/solid` / `vue` | sigil state → Solid/Vue | `createSignal` / `shallowRef` mirror + owner cleanup  | ~30 lines each |

## 5. Comparison summary

| Framework / approach   | Host interface size        | View syntax                   | Children typing                     | SSR through the host?                                | Fine-grained? |
| ---------------------- | -------------------------- | ----------------------------- | ----------------------------------- | ---------------------------------------------------- | ------------- |
| Solid universal        | 10 required                | JSX (compiled) or `@solidjs/html` | no                                  | no (separate `ssr()` compile target)                  | yes           |
| Vue runtime-core       | 10 required + 4 optional   | templates / JSX / `h`         | no                                  | no (separate server renderer)                        | vdom (Vapor: yes, DOM-only) |
| React reconciler       | ~40                        | JSX                           | no                                  | no (react-dom/server)                                | no            |
| Preact                 | 0 (DOM only, hooks)        | JSX / `h` / htm               | no                                  | separate package                                     | no (signals add it) |
| Effect UI              | 11 required + 11 optional  | `h.tag.method().children()`   | **yes, per vocabulary category; requirements `R` too** | **yes** (server host + `hydration` capability) | no (VDOM per component) |
| Lit                    | 0 (DOM only)               | tagged templates              | no                                  | separate package                                     | yes (parts)   |
| Ink / @opentui/react   | reconciler config          | JSX                           | no                                  | n/a                                                  | no            |
| @opentui/solid         | universal (10)             | JSX                           | no                                  | n/a                                                  | yes           |
| **sigil (proposed)**   | **8 required + `commit`, `hydration`, `delegate` optional** | **builder first, JSX adapter optional** | **yes: `View<Tag>` + per-host content model** | **yes: `StringHost`** | yes |

## 6. Recommendations for sigil

1. **Define `Host<Node, Element>` with 8 operations** (§1.2: `createElement(tag, parent?)`, `createText`,
   `setText`, `setProp(el,key,next,prev)`, `insert(parent,node,anchor?)`, `remove`, `parentOf`, `nextOf`)
   plus optional `commit()`, `hydration`, `delegate`. Signals stay host-free, like Solid universal's
   `rxcore` split but without making reactivity pluggable (sigil *is* the reactive core).
2. **Drop comment nodes from the core.** Regions and `For` rows use `createText("")` anchors (Solid
   universal) or a "first/last node rendered" range (Effect UI). Replace `DocumentFragment` with an
   unattached region that buffers its nodes until inserted.
3. **Move DOM semantics into `DomHost`**: `booleanAttributes`, `propertyKeys`, `style` objects, `on*`
   listener swapping, `svg` namespace (from `parent`). `bind={…}` becomes core: it diffs a prop bag and
   calls `host.setProp`, so it works on every host.
4. **Call `host.commit()` once when the outermost `batch`/flush ends.** Terminal (frame), Fabric
   (`completeRoot`) and a string host all need it; DOM ignores it.
5. **Make the builder the primary syntax**, Effect UI style but reactive: `h.ul.class(() => …).on("click",
   f).children(…)`, with `h.br` usable bare. Accessors in props/children stay the reactive boundary, as
   today. Keep builders as **classes per content category** (`VoidElement`, `PhrasingElement`,
   `ListElement`, `TableElement`, `FlowElement`) for readable errors.
6. **Type children by content model with a branded `View<Tag>`** (checked in §3.1 on TS 7.0.2): `ul`/`ol`
   only `li`, `select` only `option`/`optgroup`, `tr` only `td`/`th`, `p`/`span`/`button` only phrasing,
   void elements without `.children`. Components keep their root tag; `View<string>` is the opaque escape
   hatch. Each host supplies its `ContentModel` as part of its vocabulary (DOM, OpenTUI, native).
7. **Keep JSX as a thin optional adapter** (`sigil/jsx-runtime`, today's 49 lines) that maps to the same
   builders and returns `View<string>`. Document that JSX loses content-model and requirements typing
   because of TypeScript #14729/#21699 (open since 2017/2018).
8. **Carry Effect requirements through views** later (Effect UI `View.WithRequirements`): a component
   that `fork`s an Effect needing `Notes` makes its parent's `R` include `Notes`, so `render`'s
   `Effect<void, never, Scope | R>` is checked against the Layer (today `R` is unchecked).
9. **Write `StringHost` for SSR** (nodes are plain objects, watchers run once then dispose) before
   designing hydration; reuse Effect UI's `Hydration` shape (`firstChild`, `inspect`, `getAttr`,
   `adoptProp`) when hydrating.
10. **Prototype `fromEffectUiHost`** to render sigil into Effect UI's `OpenTuiHost` and `NativeHost`:
    it is the fastest path to a terminal and a native target, and it tests that the 8-op contract is
    enough. Pass handler functions as opaque `setEvents` values with a calling `dispatch`.
11. **Ship `@sigil/react` on `useSyncExternalStore`** (effect-atom pattern: one cached store per signal so
    `subscribe` is stable; `computed` as the selector; skip the first watcher run). Machines bind
    directly via `service.subscribe`/`service.state`, as XState's `useSelector` does.
12. **Ship a `Mount`-based island for Effect UI** (`renderUnsafe` into the mount node, args `Stream` →
    signals, dispose in a finalizer). Effect UI has no React or foreign-store interop to copy; `Mount`,
    `Subscription` and `UiAtom.share` are its three extension points.
13. **Normalise `connect` bags per host** (zag's `normalizeProps`): machines emit a neutral part
    vocabulary, the host vocabulary maps it (`onClick` → DOM listener, OpenTUI `onMouseDown`, RN `onPress`).
14. **Not recommended:** tagged templates as the main syntax (fast but untyped structure), a
    react-reconciler-sized host (40 methods for features sigil does not have), or Preact-style "fake a
    DOM" for other targets (couples every host to DOM semantics).
