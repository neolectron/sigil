import { mergeConfig, type Plugin, type UserConfig } from "vite"

/**
 * The Vite setup every sigil app needs, in one place:
 *
 * - one copy of `effect`, or services and schemas from two copies stop matching;
 * - JSX compiled for `@sigil/jsx`, unless the app chose another runtime;
 * - tree-shaking that assumes reading a property or a global has no side
 *   effect. Effect and sigil are written that way; it removes 4–9% of an app
 *   (bench/size, docs/performance.md).
 *
 * Route code splitting needs nothing here: `Route.lazy(() => import(...))`
 * makes a chunk, and the router fetches it on hover with the route's data.
 */
export const sigil = (): Plugin => ({
  name: "sigil",
  config: (config) => {
    const jsx: UserConfig =
      config.oxc === false || config.oxc?.jsx !== undefined
        ? {}
        : { oxc: { jsx: { runtime: "automatic", importSource: "@sigil/jsx" } } }
    return mergeConfig(jsx, {
      resolve: { dedupe: ["effect"] },
      build: {
        rolldownOptions: {
          treeshake: {
            propertyReadSideEffects: false,
            unknownGlobalSideEffects: false,
          },
        },
      },
    })
  },
})
