# contributing

Thanks for taking an interest in [roborally](README.md). This is a small, single-maintainer
project — a Meteor 3 port of an older Meteor 1/2 game — so the process is deliberately light.

Bug reports and fixes are the most useful contributions. Before starting anything large, please
open an issue first so we can agree on the shape of it; a rewrite nobody asked for is no fun to
receive or to decline.

## how to contribute

1. **Fork** the repo and clone your fork.
2. **Branch** off `main`. Any name is fine.
3. **Make the change.** Keep it focused — one concern per pull request. A small PR gets reviewed;
   a large mixed one stalls.
4. **Check it locally** before pushing:

   ```
   meteor npm run lint
   meteor npm run typecheck
   meteor npm run format
   meteor npm test
   ```

   All four must be clean. `format` rewrites files, so re-check `git status` afterwards. The
   browser smoke test (`meteor npm run test:e2e`, see [tests](#tests)) is optional locally — CI
   runs it on every PR — but worth a run if you touched the build config, a stylesheet or a
   component.

5. **Open a pull request against `main`.** Say what changed and why. If it fixes an issue, link it.
6. **CI runs automatically** — lint, typecheck, format, the vitest suite, the browser smoke test,
   and a full production Docker build. All of it must pass. See [ci](#ci) below for what each job
   does.

Some things worth knowing:

- **The official rulebook is the reference, not the whole story.** RoboRally is an existing board
  game and its rulebook (not included in the repo) is what the game aims at. The port does already
  differ from it in places — some deliberate, some forced by the limits of the implementation — and
  those are meant to be revisited over time. So a mismatch is not automatically a bug: please open an issue and
  ask before "correcting" one, since the existing behaviour may be load-bearing.
- **Match the surrounding style.** No implicit globals — every shared symbol is an ES module
  export, and ESLint treats `no-undef` as an error. The app is TypeScript, client and
  server; see [types](#types).
- **Tests are welcome** anywhere, and expected for game-logic changes. The suite needs no Meteor
  and no MongoDB, so adding a case is cheap.
- **Releases are cut by the maintainer.** You do not need to bump a version or tag anything.
- **Licence.** This project is GPL-2.0. By contributing you agree your work ships under it.

## development setup

Requires Meteor; the release is pinned in `.meteor/release`. `meteor npm` and `meteor node` run npm
and node from Meteor's own toolchain, which is what the scripts below expect.

```
meteor npm install
meteor run
```

The dev server listens on `http://localhost:3000` and starts its own MongoDB, as a single-node
replica set on `:3001`. Rspack runs a second HMR server on `:8080` alongside it. An edit to a
React component hot-patches through react-refresh with the page's state kept (typed text, the
board mid-turn); an edit to a stylesheet or to `client/main.js` reloads the page, normally
visible in well under a second. The server log prints `=> Client modified -- refreshing` either
way, so the log line is not the signal — the surviving state is.

For settings, copy `settings-dev.json.example` to `settings-dev.json` (gitignored) and run
`meteor npm run dev`, which is `meteor run --settings settings-dev.json`.

To develop against the Docker image instead, which mounts the source for live reload:

```
docker compose -f docker-compose-dev.yml up --build
```

That image is `node:26` with Meteor installed from `.meteor/release`, so the project pin is the
single source of truth and a version bump touches one file. It listens on 3000 and 8080. Its
entrypoint passes
`--settings $SETTINGS_FILE` (default `settings-dev.json`) to `meteor run` when the file exists, so
settings stay reactive there too; an inline `METEOR_SETTINGS` still wins if you set one.

`node_modules` and `.meteor/local` live in named volumes rather than in the bind mount, because
their native bindings and toolchain symlinks are platform-specific and the host's macOS copies do
not work inside the container. Docker only seeds a volume from the image while the volume is empty,
so after changing `package.json` the volumes have to be dropped:

```
docker compose -f docker-compose-dev.yml down -v
docker compose -f docker-compose-dev.yml up --build
```

`down -v` takes the dev mongo volumes with it. To keep the database, drop just the two:
`docker volume rm roborally_dev-node-modules roborally_dev-meteor-local`.

Wipe the build artifacts with `rm -rf _build .meteor/local`, or add `node_modules package-lock.json`
for a full clean.

## tests

Two suites, both under `test/`.

### unit and integration — vitest

```
meteor npm test
meteor npm run test:watch
```

A [vitest](https://vitest.dev) suite (`test/both`, `test/server`, `test/client`) covering the game
model — board composition and wall/movement queries, deck composition and dealing,
movement/conveyor/gear/pusher/laser resolution, the phase machine — plus the server methods,
publications, cron jobs and account rules through a small Meteor shim (`test/setup.js`), and
every React component rendered for real with `@testing-library/react` in a jsdom environment,
routed through a memory router (`test/helpers/router.tsx`). The tests import the ES modules
directly and need no Meteor, no MongoDB and no network, so the whole suite runs in a few
seconds. Its config is `test/vitest.config.mjs`.

What it cannot see: it never builds a bundle or evaluates a stylesheet, and its reactivity shims
are inert — `useTracker` reads once and never re-renders — so it stays green through a broken
build-config change and through anything that depends on React's flush timing or on a reactive
source flipping mid-flight. That is what the next suite is for.

### browser smoke test — Playwright

```
meteor npm run e2e:install   # once per machine: downloads Chromium
meteor npm run test:e2e
```

One [Playwright](https://playwright.dev) journey, `test/e2e/smoke.spec.js`: a fresh account signs
up, creates a game, changes the board, starts a solo game, programs five cards and watches the first
register resolve. Along the way it checks that every stylesheet layer applies, that the lobby and
the board page fit a phone, and that the browser logged no unexpected errors. It is the only test that sees the build.

`test:e2e` starts `meteor run --settings test/e2e/settings.json` itself, waits for port 3000, runs
the journey and shuts the server down again — about 15 seconds when the build cache is warm. Port
3000 must be free, so stop a running dev server first. For a faster loop, start that exact command
in another terminal and re-run `test:e2e` as often as you like; Playwright reuses a server it finds
on 3000. Do not point it at `meteor npm run dev`, though: if your `settings-dev.json` has an email
allowlist, the sign-up step fails with a 403.

On a failure the HTML report opens with a trace of the run. Reports and traces land in
`test/e2e/playwright-report/` and `test/e2e/test-results/`, both gitignored.
`meteor npm run test:e2e:ui` opens Playwright's UI mode. After a `@playwright/test` version bump,
run `e2e:install` again so the browser matches.

## types

```
meteor npm run typecheck
```

`both/`, `collections/`, `server/`, `client/` and the component tests are TypeScript under `strict`,
checked by `tsc --noEmit` against the root `tsconfig.json`. The build does not type-check — SWC only
strips types — so this script is the only thing that catches a type error, and CI runs it on every PR.
Three conventions to match:

- **Import specifiers name the real file**, extension included: `import { Tile } from './tile.ts'`.
  Nothing in the build or the test runner rewrites `.js` to `.ts`, so renaming a module means
  updating every importer, tests included.
- **No `any`.** `@typescript-eslint/no-explicit-any` is an error, and a `!`, an `as` or a
  `@ts-expect-error` wants a one-line comment saying why it is safe.
- **Only the client entry point is JavaScript** — `client/main.js` — and so are the tests
  under `test/` that render no component. Every component under `client/views/` is `.tsx`, `client/helper/` and
  `client/lib/` are `.ts`, and every component test is `.tsx` and type-checked. Match what is
  already in the directory you are adding to.

Types for the Atmosphere packages the app imports are hand-written in `both/types/*.d.ts`, so an
import from a package that is not declared there is a compile error until you add it.

## lint and format

```
meteor npm run lint
meteor npm run format
```

ESLint treats `no-undef` as an error. Every app symbol is an ES module export, so a reintroduced
implicit global fails the lint rather than waiting to surface as a runtime `ReferenceError`. In
`.ts` files that rule and `no-unused-vars` are off, because the compiler owns both and
`typescript-eslint` replaces the second. Both commands should stay at zero errors and zero
warnings.

## ci

Three GitHub Actions workflows gate a change, in `.github/workflows/` (a fourth,
`dockerhub-description.yml`, only syncs the Docker Hub description from `README.md` on pushes to
`main`):

- `ci.yml` — on every push to `main` and every PR. Runs `npm ci`, `npm run lint`,
  `npm run typecheck`, `npm run format:check` and `npm test` on Node 26. No Meteor, no Docker, no
  MongoDB: `tsc` and the vitest suite both run under plain `npm`, so the job takes about a
  minute.
- `image.yml` — on every PR, builds the production `Dockerfile` for `linux/amd64` and throws the
  result away. This is the only check that catches a broken `meteor build`; the vitest suite
  cannot. On a `v*` tag it builds both architectures and publishes the image to Docker Hub;
  releases are cut by the maintainer.
- `e2e.yml` — on every push to `main` and every PR. Installs Meteor from `.meteor/release` and
  Chromium, then runs the Playwright smoke test against `meteor run` on the runner — a little under
  two minutes end to end, most of it downloads. The HTML report is uploaded as a workflow artifact;
  after a failure it carries the trace.

Dependabot runs weekly against npm and the actions, grouped into one PR per group. `typescript`
majors are ignored, because `typescript-eslint` does not accept TypeScript 7 yet. The reason and the
removal condition are in `.github/dependabot.yml`.
