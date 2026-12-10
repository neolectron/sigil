import {
  type Child,
  component,
  element,
  type Props,
  type ServiceFreeChild,
} from "sigil/render"

/**
 * The optional JSX adapter: `jsxImportSource: "@sigil/jsx"`. It produces the
 * same Views as `h`, so JSX and builder code mix freely. JSX cannot type
 * children (every expression is `JSX.Element`), so use `h` where the content
 * model matters.
 *
 * For the same reason a JSX expression cannot carry the services its
 * components need. So JSX only accepts components that need none (Effect
 * bodies are fine): a component that reads a service is a type error in JSX.
 * Read services in the page body, which is typed, and pass values down.
 */

/** What JSX accepts: views that need no services. */
export type JsxChild = ServiceFreeChild

type Accessible<A> = A | (() => A)

type EventHandlers = {
  readonly [K in keyof GlobalEventHandlersEventMap as `on${Capitalize<K>}`]?: (
    event: GlobalEventHandlersEventMap[K],
  ) => void
}

/** Attributes accept a value or an accessor; an accessor binds the attribute fine-grained. */
export interface HTMLAttributes extends EventHandlers {
  readonly children?: JsxChild
  readonly class?: Accessible<string | undefined>
  readonly id?: Accessible<string | undefined>
  readonly style?: Accessible<Record<string, string | number | undefined>>
  /** A reactive prop bag, such as a machine part from `connect`. */
  readonly bind?: () => Props
  readonly ref?: (element: HTMLElement) => void
  readonly [attribute: string]: unknown
}

export const Fragment = (props: { readonly children?: JsxChild }): JsxChild =>
  props.children

export const jsx = (
  type: string | ((props: never) => Child),
  props: Props,
): Child =>
  typeof type === "string"
    ? element(type, props)
    : type === Fragment
      ? (props["children"] as Child)
      : component(type as (props: Props) => Child)(props)

export const jsxs = jsx
export const jsxDEV = jsx

export declare namespace JSX {
  /**
   * Service-free, so a component that needs a service is a type error in JSX.
   * It may still need `Scope` (Effect bodies), so JSX is rendered with `render`.
   */
  type Element = ServiceFreeChild
  interface ElementChildrenAttribute {
    children: {}
  }
  type IntrinsicElements = {
    readonly [K in keyof HTMLElementTagNameMap]: HTMLAttributes
  } & {
    readonly [K in keyof SVGElementTagNameMap]: HTMLAttributes
  }
}
