import { Cause, Context, Duration, Effect, Exit, Fiber, Scope } from "effect"

/**
 * A renderer-agnostic statechart in the zag-js style: the machine owns the
 * behaviour, `connect` turns its state into prop bags, and any renderer
 * (sigil's DOM, React through useSyncExternalStore, a terminal) draws them.
 *
 * States are a tagged union with per-state data, so impossible combinations
 * of flags can't be written. Every state gets its own Scope: its `effects`
 * and `after` timers are fibers in that Scope, and leaving the state
 * interrupts them. Transitions are pure functions of (state, event, props).
 */

export interface Tagged {
  readonly _tag: string
}

type ByTag<U extends Tagged, K extends U["_tag"]> = Extract<
  U,
  { readonly _tag: K }
>

export interface Ctx<S extends Tagged, E extends Tagged, P, St extends S = S> {
  readonly state: St
  readonly props: P
  readonly send: (event: E) => void
  readonly scope: MachineScope
}

export interface TransitionCtx<
  S extends Tagged,
  E extends Tagged,
  P,
  St extends S,
  Ev extends E,
> extends Ctx<S, E, P, St> {
  readonly event: Ev
}

/** `undefined` means "not handled here": the event is ignored, or bubbles to the root `on`. */
export type Transition<
  S extends Tagged,
  E extends Tagged,
  P,
  St extends S,
  Ev extends E,
> = (ctx: TransitionCtx<S, E, P, St, Ev>) => S | undefined

export type Handlers<S extends Tagged, E extends Tagged, P, St extends S> = {
  readonly [K in E["_tag"]]?: Transition<S, E, P, St, ByTag<E, K>>
}

export interface StateNode<
  S extends Tagged,
  E extends Tagged,
  P,
  R,
  St extends S,
> {
  readonly on?: Handlers<S, E, P, St>
  /** Runs once on entry, inside the state's Scope. */
  readonly entry?: (ctx: Ctx<S, E, P, St>) => Effect.Effect<void, never, R>
  /** Runs once on exit, after the state's effects were interrupted (a focus trap is released before focus returns). */
  readonly exit?: (ctx: Ctx<S, E, P, St>) => Effect.Effect<void, never, R>
  /** Long-running work owned by the state: forked on entry, interrupted on exit. */
  readonly effects?: ReadonlyArray<
    (ctx: Ctx<S, E, P, St>) => Effect.Effect<void, never, R | Scope.Scope>
  >
  /** Delayed transitions, cancelled if the state is left first. */
  readonly after?: ReadonlyArray<{
    readonly delay: (ctx: Ctx<S, E, P, St>) => Duration.Input | undefined
    readonly to: (ctx: Ctx<S, E, P, St>) => S | undefined
  }>
  readonly tags?: ReadonlyArray<string>
}

export interface MachineConfig<S extends Tagged, E extends Tagged, P, I, R> {
  readonly id: string
  /** Fills defaults: user input in, complete props out. */
  readonly props: (input: I) => P
  readonly initial: (props: P) => S
  readonly states: {
    readonly [K in S["_tag"]]: StateNode<S, E, P, R, ByTag<S, K>>
  }
  /** Handled in every state unless the state handles the event itself. */
  readonly on?: Handlers<S, E, P, S>
  /**
   * Reconciles controlled props: called when props change, returns the state
   * the machine must move to (or `undefined` to stay).
   */
  readonly sync?: (ctx: {
    readonly state: S
    readonly props: P
    readonly previous: P
  }) => S | undefined
}

export interface Machine<
  S extends Tagged,
  E extends Tagged,
  P,
  I,
  R,
> extends MachineConfig<S, E, P, I, R> {
  readonly _S: S
  readonly _E: E
}

export const make =
  <S extends Tagged, E extends Tagged>() =>
  <P, I, R = never>(
    config: MachineConfig<S, E, P, I, R>,
  ): Machine<S, E, P, I, R> =>
    config as Machine<S, E, P, I, R>

export type StateOf<M> =
  M extends Machine<infer S, any, any, any, any> ? S : never
export type EventOf<M> =
  M extends Machine<any, infer E, any, any, any> ? E : never
export type PropsOf<M> =
  M extends Machine<any, any, infer P, any, any> ? P : never
export type InputOf<M> =
  M extends Machine<any, any, any, infer I, any> ? I : never

/** Ids and element lookup for one machine instance, like zag's `scope`. */
export interface MachineScope {
  readonly id: (part: string) => string
  readonly element: (part: string) => HTMLElement | null
}

let instances = 0

const makeScope = (
  machineId: string,
  explicit: string | undefined,
): MachineScope => {
  const base = explicit ?? `${machineId}-${++instances}`
  const id = (part: string) => `${base}:${part}`
  return {
    id,
    element: (part) =>
      typeof document === "undefined"
        ? null
        : document.getElementById(id(part)),
  }
}

/**
 * The pure step function. It is what the interpreter runs and what tests
 * call: no fibers, no DOM.
 */
export const transition = <S extends Tagged, E extends Tagged, P, I, R>(
  machine: Machine<S, E, P, I, R>,
  state: S,
  event: E,
  props: P,
  scope: MachineScope = makeScope(machine.id, "pure"),
  send: (event: E) => void = () => {},
): S | undefined => {
  const node = machine.states[state._tag as S["_tag"]] as StateNode<
    S,
    E,
    P,
    R,
    S
  >
  const ctx = { state, props, send, scope, event }
  const local = node.on?.[event._tag as E["_tag"]] as
    Transition<S, E, P, S, E> | undefined
  const next = local?.(ctx)
  if (next !== undefined) return next
  const global = machine.on?.[event._tag as E["_tag"]] as
    Transition<S, E, P, S, E> | undefined
  return global?.(ctx)
}

export type Listener<S> = (state: S) => void

/**
 * What `connect` functions take: the renderer-neutral face of a running
 * machine. A renderer adapter makes `state` reactive in its own terms (a
 * signal in sigil, a `useSyncExternalStore` snapshot in React, a Model field
 * in effect/ui), so one `connect` serves every renderer.
 */
export interface Handle<S extends Tagged, E extends Tagged, P> {
  readonly state: () => S
  readonly send: (event: E) => void
  readonly service: Service<S, E, P>
  readonly matches: (...tags: ReadonlyArray<S["_tag"]>) => boolean
}

/** A running machine: a tiny external store plus `send`. */
export interface Service<S extends Tagged, E extends Tagged, P> {
  readonly state: () => S
  readonly props: () => P
  readonly send: (event: E) => void
  readonly setProps: (props: P) => void
  readonly subscribe: (listener: Listener<S>) => () => void
  readonly matches: (...tags: ReadonlyArray<S["_tag"]>) => boolean
  readonly hasTag: (tag: string) => boolean
  readonly scope: MachineScope
}

export interface StartOptions {
  readonly id?: string
  /** Called after every transition, for devtools and logging. */
  readonly inspect?: (entry: {
    readonly from: Tagged
    readonly event: Tagged
    readonly to: Tagged
  }) => void
}

/**
 * Starts a machine outside Effect (what renderer adapters use). Effects run
 * with `services`. Returns the service and a `stop` that runs the current
 * state's exit and interrupts its fibers.
 */
export const startSync = <S extends Tagged, E extends Tagged, P, I, R>(
  machine: Machine<S, E, P, I, R>,
  input: I,
  services: Context.Context<R>,
  options: StartOptions = {},
): { readonly service: Service<S, E, P>; readonly stop: () => void } => {
  const run = Effect.runForkWith(services)
  const scope = makeScope(machine.id, options.id)
  let props = machine.props(input)
  let state = machine.initial(props)
  let stateScope: Scope.Closeable | undefined
  let stopped = false
  let busy = false
  const queue: Array<E> = []
  const listeners = new Set<Listener<S>>()

  const nodeOf = (s: S) =>
    machine.states[s._tag as S["_tag"]] as StateNode<S, E, P, R, S>
  const ctxOf = (s: S): Ctx<S, E, P, S> => ({ state: s, props, send, scope })

  const enter = (s: S) => {
    const node = nodeOf(s)
    const ctx = ctxOf(s)
    const owned = Scope.makeUnsafe()
    stateScope = owned
    // runFork starts synchronously, so listeners are attached before send returns.
    const fork = <A, Err>(effect: Effect.Effect<A, Err, R | Scope.Scope>) => {
      const fiber = run(Effect.provideService(effect, Scope.Scope, owned))
      Effect.runSync(Scope.addFinalizer(owned, Fiber.interrupt(fiber)))
    }
    if (node.entry !== undefined) fork(node.entry(ctx))
    for (const effect of node.effects ?? []) fork(effect(ctx))
    for (const delayed of node.after ?? []) {
      const delay = delayed.delay(ctx)
      if (delay === undefined) continue
      fork(
        Effect.sleep(delay).pipe(
          Effect.andThen(
            Effect.sync(() => {
              if (state !== s) return
              const next = delayed.to(ctxOf(s))
              if (next !== undefined) commit(s, { _tag: "@after" }, next)
            }),
          ),
        ),
      )
    }
  }

  const leave = (s: S) => {
    const node = nodeOf(s)
    const owned = stateScope
    stateScope = undefined
    const exit = node.exit?.(ctxOf(s)) ?? Effect.void
    const close =
      owned === undefined ? Effect.void : Scope.close(owned, Exit.void)
    run(Effect.andThen(close, exit))
  }

  const commit = (from: S, event: Tagged, to: S) => {
    if (to === from) return
    const sameNode = to._tag === from._tag
    if (!sameNode) leave(from)
    state = to
    if (!sameNode) enter(to)
    options.inspect?.({ from, event, to })
    for (const listener of listeners) listener(state)
  }

  function send(event: E): void {
    if (stopped) return
    queue.push(event)
    if (busy) return
    busy = true
    try {
      while (queue.length > 0) {
        const next = queue.shift()!
        const target = transition(machine, state, next, props, scope, send)
        if (target !== undefined) commit(state, next, target)
      }
    } finally {
      busy = false
    }
  }

  const service: Service<S, E, P> = {
    state: () => state,
    props: () => props,
    send,
    scope,
    setProps: (next) => {
      const previous = props
      props = next
      const target = machine.sync?.({ state, props, previous })
      if (target !== undefined) commit(state, { _tag: "@props" }, target)
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    matches: (...tags) => tags.includes(state._tag as S["_tag"]),
    hasTag: (tag) => nodeOf(state).tags?.includes(tag) === true,
  }

  enter(state)

  return {
    service,
    stop: () => {
      if (stopped) return
      stopped = true
      leave(state)
      listeners.clear()
    },
  }
}

/** Starts a machine for the lifetime of the current Scope. */
export const start = <S extends Tagged, E extends Tagged, P, I, R>(
  machine: Machine<S, E, P, I, R>,
  input: I,
  options?: StartOptions,
): Effect.Effect<Service<S, E, P>, never, R | Scope.Scope> =>
  Effect.gen(function* () {
    const services = yield* Effect.context<R>()
    const { service, stop } = startSync(machine, input, services, options)
    yield* Effect.addFinalizer(() => Effect.sync(stop))
    return service
  })

/** Awaits a fiber's exit, ignoring interruption (state left before it ended). */
export const settled = <A, E>(fiber: Fiber.Fiber<A, E>): Effect.Effect<void> =>
  Fiber.await(fiber).pipe(
    Effect.flatMap((exit) =>
      Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)
        ? Effect.logError("machine effect failed", exit.cause)
        : Effect.void,
    ),
  )

/** Anatomy: the named parts of a component, stamped with data-scope/data-part. */
export const anatomy = <const Parts extends ReadonlyArray<string>>(
  name: string,
  parts: Parts,
) =>
  Object.fromEntries(
    parts.map((part) => [part, { "data-scope": name, "data-part": part }]),
  ) as {
    readonly [K in Parts[number]]: {
      readonly "data-scope": string
      readonly "data-part": K
    }
  }
