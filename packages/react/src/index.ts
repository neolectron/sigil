import { Context } from "effect"
import {
  type HTMLAttributes,
  type ReactNode,
  createContext,
  createElement,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useSyncExternalStore,
} from "react"
import { Machine } from "sigil/machine"
import { type Accessor, root, untrack, watch } from "sigil/signal"

/**
 * React adapter for sigil: signals and machines become external stores read
 * through `useSyncExternalStore`, and the kit's DOM-flavoured prop bags are
 * renamed to React props by `normalizeProps`.
 */

const ServicesContext = createContext<Context.Context<never>>(Context.empty())

/** Provides the Effect services machine effects run with. */
export const SigilProvider = (props: {
  readonly services: Context.Context<never>
  readonly children?: ReactNode
}): ReactNode =>
  createElement(ServicesContext, { value: props.services }, props.children)

/**
 * Reads a signal or computed and re-renders when it changes. The value is
 * cached, so an accessor returning a fresh object per call does not loop.
 * Pass a stable accessor: a new one resubscribes.
 */
export const useSignal = <A>(accessor: Accessor<A>): A => {
  const store = useMemo(() => {
    let value = untrack(accessor)
    return {
      get: () => value,
      subscribe: (notify: () => void) =>
        root((dispose) => {
          let first = true
          watch(() => {
            const next = accessor()
            if (first) {
              first = false
              return
            }
            if (Object.is(next, value)) return
            value = next
            notify()
          })
          return dispose
        }, undefined),
    }
  }, [accessor])
  return useSyncExternalStore(store.subscribe, store.get, store.get)
}

interface Running<S extends Machine.Tagged, E extends Machine.Tagged, P> {
  readonly service: Machine.Service<S, E, P>
  readonly stop: () => void
  stopped: boolean
}

const shallowEqual = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true
  if (
    typeof a !== "object" ||
    typeof b !== "object" ||
    a === null ||
    b === null
  )
    return false
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  return keys.every((key) =>
    Object.is(
      (a as Record<string, unknown>)[key],
      (b as Record<string, unknown>)[key],
    ),
  )
}

/**
 * Runs a machine for the component's lifetime and returns the handle the
 * kit's `connect` functions take. StrictMode's dev remount stops it and starts
 * a fresh one; `input` changes are pushed with `setProps` (controlled props).
 */
export const useMachine = <
  S extends Machine.Tagged,
  E extends Machine.Tagged,
  P,
  I,
  R,
>(
  machine: Machine.Machine<S, E, P, I, R>,
  input: I,
  options?: Machine.StartOptions,
): Machine.Handle<S, E, P> => {
  const services = useContext(ServicesContext) as Context.Context<R>
  const id = useId()
  const start = (): Running<S, E, P> => {
    const started = Machine.startSync(machine, input, services, {
      id,
      ...options,
    })
    const running: Running<S, E, P> = {
      service: started.service,
      stopped: false,
      stop: () => {
        running.stopped = true
        started.stop()
      },
    }
    return running
  }
  const ref = useRef<Running<S, E, P> | null>(null)
  ref.current ??= start()
  const [, restarted] = useReducer((n: number) => n + 1, 0)
  useLayoutEffect(() => {
    if (ref.current!.stopped) {
      ref.current = start()
      restarted()
    }
    return ref.current!.stop
  }, [])
  const { service } = ref.current
  const previous = useRef(input)
  useLayoutEffect(() => {
    if (shallowEqual(previous.current, input)) return
    previous.current = input
    service.setProps(machine.props(input))
  })
  const state = useSyncExternalStore(
    service.subscribe,
    service.state,
    service.state,
  )
  return {
    state: () => state,
    send: service.send,
    service,
    matches: (...tags) => tags.includes(state._tag as S["_tag"]),
  }
}

const renames: Record<string, string> = {
  tabindex: "tabIndex",
  class: "className",
  for: "htmlFor",
  readonly: "readOnly",
}

/** What `normalizeProps` returns: spreadable on any intrinsic element. */
export type NormalizedProps<T extends Element> = HTMLAttributes<T> & {
  readonly type?: "button" | "submit" | "reset"
  readonly htmlFor?: string
  readonly readOnly?: boolean
}

/** Maps a kit prop bag (DOM attribute names) to React props, dropping `undefined`. */
export const normalizeProps = <T extends Element = HTMLElement>(
  bag: object,
): NormalizedProps<T> => {
  const props: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(bag)) {
    if (value !== undefined) props[renames[key] ?? key] = value
  }
  return props as NormalizedProps<T>
}
