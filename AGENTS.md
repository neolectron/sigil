# Changing sigil

- Read `node_modules/effect/AGENTS.md` before writing Effect code, and `docs/design.md` before changing the
  framework.
- Run commands through the flake: `nix develop -c pnpm …`. `pnpm check` and `pnpm test` must pass.
- The signal graph is synchronous; Effect runs async work. Fibers started from the UI are tied to an owner
  (`fork`, `resource`, `action`) or to a machine state Scope, never left running.
- Component behaviour goes in a machine with `connect` in `packages/kit`; markup only spreads its parts with
  `bind`.
- A bug fix comes with a regression test. Router and kit behaviour is tested through the DOM (happy-dom).
- Visual changes: run `pnpm dev` and check the page in a browser.
