# @ilokesto/store

Run `pnpm check` for the CI quality gate (typecheck, then the full test suite).
Use `pnpm test:watch` for unit-test development.

This repository owns the framework-agnostic Store library.
Use Node 24.22.1 and pnpm 12.25.1 from this repository root.

- Keep the public API minimal and framework-agnostic; preserve compatibility.
- Keep each method at one level of abstraction. Separate meaningful branching,
  resource acquisition/release, or multi-step callbacks into named private methods.
  Do not extract trivial expressions merely to shorten a method.
- Follow [JSDOC.md](./JSDOC.md) for every runtime export, including internal
  modules, public constructors and own public callable members. Run
  `pnpm lint:jsdoc`; `test:tooling` enforces the semantic contract.
- Preserve JSDoc in emitted declarations; source documentation changes must not
  change runtime behavior or public signatures.
- Source lives in `src/`; tests live in `tests/unit`, `tests/types`, and `tests/tooling`.
- Every directory in `src/` owns an `index.ts` with explicit named exports.
  Cross-directory imports and re-exports use the destination directory's
  `index.js`; same-directory implementation imports use direct file paths to
  avoid circular barrel imports. Shared must not depend on core, utils, or
  the package root. Core must not depend on utils. Core and utils may depend
  on shared; public shared types are re-exported through core.
  Internal directory APIs are not additional npm package entry points.
- Maintain installation, basic usage, and limitations in `README.md` and
  `README.ko.md`. There is no official documentation website.
- Keep version, exports, runtime behavior, and migration history intact.
- Only this library and private workspaces in this repository may use workspace
  links. Other ilokesto libraries are registry dependencies.
- Run `pnpm typecheck` and `pnpm test`; the aggregate builds and runs every suite once.
- Individual suites: `test:unit`, `test:types`, and `test:tooling`.
- Repository setup alone does not require a Changeset. Consumer-facing changes
  require a root Changeset.
- `release:verify --sha <full-SHA>` is read-only. Main updates maintain the
  Changesets release PR; its merge publishes only the exact successful Verify
  artifact through GitHub Actions. Never publish locally.
