# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Moss is a Holochain-based runtime for composable peer-to-peer collaboration tools. It's an Electron application that manages Holochain conductor instances, group DNAs, and applets ("Tools"). Each group is a private peer-to-peer network where users can install and compose tools to meet their collaboration needs.

**Core Architecture**: Electron main process (Node.js + Rust utils) manages Holochain conductor subprocesses, while the renderer process provides a web UI that loads applet iframes. Applets communicate via `@theweave/api` and make Holochain zome calls through WebSocket connections.

## Repository state (facts, keep current)

- **`main` is the release line and the default branch.** It runs Moss on the Lightningrod Holochain fork (mDNS LAN discovery and the hello/PoK access module). `binarySources` in `holochain-checksums.json` points the binary fetch at the fork release. Every Moss release is cut from `main`, and feature PRs and Dependabot PRs target it. `upstream-0.7` tracks stock Holochain 0.7.x so that Moss stays compatible with upstream. It never takes the fork's `binarySources` or LAN-discovery changes. `main-0.6` is the old 0.15 line. Confirm the branch with `git branch --show-current` before you read source.
- **Holochain 0.7.2 binaries (lair 0.9.0); zomes build against HDK 0.7.1 / HDI 0.8.1** — authoritative source is `moss.config.json` and the workspace `Cargo.toml`, not this file. When you change the version, update those, not a copy here.
- The 0.7 upgrade is in progress; see `plans/holochain-0.7-upgrade.md` and `plans/forward-port-0.6-to-0.7.md` for status (both describe work that has largely landed — treat their prose as historical, verify against code).

## Requirements, Tradeoffs & Dev Instructions

0. When reporting on status, or asking questions don't add the emotional tags at the beginning and end of phrases, (you can tell you are doing this if there's an exclamation point at the end of the phrase/sentence). Just code related information.
1. Each step of the process must be built using test-driven development practices such that CI can confirm no regressions before merging a PR
2. Perfect is the enemy of the good. This plan should not be implemented to the highest possible standard of efficiency or robustness, but rather in a way that allows for reaching the functionality goals in reasonable time, and iterating on quality goals over time.
3. Don't add claude co-authored/generated messages in commit descriptions
4. **Strong typing**: when possible allways use strong typing in typescript.
5. **Holochain reference sources**: We are using Holochain 0.7.2 binaries with zomes on HDK 0.7.1 / HDI 0.8.1 — see `moss.config.json` and the workspace `Cargo.toml`. The local source lives at the same level as this repo in `../holochain-lrl`; prefer it and DO NOT web-search to research holochain. The `../holochain` checkout has the `holochain-0.7.2` tag; `../holochain-lrl` is the LRL fork and its checked-out branch may be older. When a local checkout and a compile error disagree, the resolved crate under `~/.cargo/registry/.../hdi-0.8.1` is authoritative for the pinned version.
6. **Code comments**: Code comments must explain intent (what the code is trying to achieve), not the change itself. Do not write comments that compare to prior behavior, contrast with other functions, or describe what the code is _no longer_ doing — that belongs in the PR description or commit message.
7. **UI/UX/CSS/layout (and timing/3rd-party-internal) bugs = measure, don't reason.** These emerge from how layers compose at runtime; static reasoning and "looks right" fixes will loop endlessly. Before editing: dump the _real_ DOM geometry (walk the ancestor chain incl. across shadow roots; log per element `overflowX/Y`, `clientH/scrollH` (→ which element scrolls), `clientW/scrollW`, rect `top/bottom`). Read back every DOM mutation to confirm it actually applied before building on it. A repro only counts if it reproduces the _failure_ — if the repro passes but the app fails, the repro is wrong; replicate the exact containment. With multiple candidate causes, the next action is a measurement that distinguishes them, not a fix for the likeliest. Never tune a formula whose reference frame may be broken (e.g. filling to a container that has collapsed to content height).
8. **Maintainability** Don't let file sizes get too big. Split into separate concerns when possible.
9. **Visual changes follow existing practice.** Before adding or styling a UI element (buttons, hover text, icons, spacing), find how the renderer already does it and reuse that: the existing CSS classes in `src/renderer/src/shared-styles.ts` (e.g. `moss-button`, `moss-button-icon`) and the existing component patterns (e.g. hover text is an `sl-tooltip` wrapper, not a `title` attribute). Match a nearby example rather than inventing a new style. An icon-only button also needs `aria-label` (see `main-dashboard.ts`), because the tooltip gives it hover text but no accessible name.
10. **Never use network reads.** Zome calls that take a `local` flag (`get`, `get_links`, and the `GroupClient` getters) must read with `local: true` (`GetStrategy::Local`). A network read waits on peers, so it causes delays and timeouts when the node is offline. It also brings no benefit, because gossip delivers a published record quickly. To learn that a peer has newer data, use a hint such as `meta_version` in the peer status ping, then read locally.

## Development Commands

### Setup

```bash
# Initial setup (requires nix shell with Holochain environment)
nix develop
yarn setup
```

This command installs dependencies, builds the libraries and iframes, fetches the group happ and the Holochain/lair binaries, and links packages.

It does **not** compile the Rust zomes. Run `yarn build:zomes` separately before
any `yarn build:*` distributable: the renderer imports
`target/wasm32-unknown-unknown/release/hrl_locator.wasm` directly, so without it
the renderer build fails with `Could not resolve ... hrl_locator.wasm`. That wasm
is built from `crates/hrl_locator` in this repo and is not published anywhere, so
it cannot be fetched. The release workflow runs `yarn build:zomes` as its own step
after `yarn setup:release`.

### Development Modes

```bash
# Build all TypeScript/JS code
yarn build

# Build example applet
yarn build:example-applet

# Run development mode with hot-reload (2 agents)
yarn tool-dev-example

# Run with 1 agent only
yarn tool-dev-example-1

# Run with 3 agents
yarn tool-dev-3

# Run with custom config
yarn tool-dev         # uses weave.dev.config.ts
```

Development mode starts:

- Two `@theweave/api` and `@theweave/elements` watchers for hot-reload
- Vite dev server for example applet UI on port 8888
- Multiple Electron instances (one per agent) with dev config

### Building

```bash
# Compile Rust zomes to WASM
yarn build:zomes

# Build group.happ from Rust zomes
yarn build:group-happ

# Build platform-specific distributables
yarn build:win
yarn build:mac-arm64
yarn build:mac-x64
yarn build:linux
```

### Testing

```bash
# Run all tests
yarn test

# Run specific tryorama suites (these live in the `tests` workspace, not the root
# package.json — run them from there)
yarn workspace tests test:group
yarn workspace tests test:assets

# Fast pure-node unit tests (main + renderer helper modules), no holochain needed
yarn test:unit
```

Tests use Vitest and @holochain/tryorama for Holochain DNA testing.

### Code Quality

```bash
# Format code
yarn format

# Lint (CI fails on errors; rules that old code still breaks only warn, see eslint.config.mjs)
yarn lint

# Type checking
yarn typecheck           # both node and web
yarn typecheck:node
yarn typecheck:web
```

### Localization (i18n)

Moss uses `@lit/localize` for internationalization. UI strings are marked with `msg()` and translations are stored in XLIFF files.

**Supported languages**: English (source), German (de), French (fr), Spanish (es), Turkish (tr), Italian (it), Portuguese (pt), Japanese (ja), Dutch (nl). The authoritative list lives in `src/renderer/lit-localize.json` under `targetLocales` — add or remove locales there, not here.

**Key files**:

- `src/renderer/lit-localize.json` - Configuration for lit-localize
- `src/renderer/src/locales/localization.ts` - Runtime locale management
- `src/renderer/src/locales/generated/` - Generated translation modules (do not edit directly)
- `src/renderer/xliff/` - XLIFF translation files, one per target locale (`de.xlf`, `fr.xlf`, `es.xlf`, `tr.xlf`, `it.xlf`, `pt.xlf`, `ja.xlf`, `nl.xlf`)

#### Adding/Changing/Deleting Strings

1. **Mark strings for translation** in your component:

   ```typescript
   import { msg } from '@lit/localize';
   import { localized } from '@lit/localize';

   @localized()
   @customElement('my-component')
   export class MyComponent extends LitElement {
     render() {
       return html`<div>${msg('Hello World')}</div>`;
     }
   }
   ```

2. **Extract strings** to XLIFF files:

   ```bash
   cd src/renderer && npx lit-localize extract
   ```

   This scans all source files for `msg()` calls and updates the XLIFF files with new/changed strings.

3. **Add translations** to each XLIFF file (`src/renderer/xliff/*.xlf`):
   - Find the new `<trans-unit>` entries (they will have empty `<target>` tags)
   - Add the translated text inside the `<target>` tag
   - Example:
     ```xml
     <trans-unit id="s1234567890abcdef">
       <source>Hello World</source>
       <target>Hallo Welt</target>
     </trans-unit>
     ```

4. **Build translations** to generate TypeScript modules:

   ```bash
   cd src/renderer && npx lit-localize build
   ```

   This generates/updates files in `src/renderer/src/locales/generated/`.

5. **Verify** the build succeeds:
   ```bash
   yarn typecheck:web
   ```

#### Tips

- When **deleting** a string, run `extract` then `build` - obsolete translations are automatically removed
- When **changing** a string, it gets a new ID - add translations for the new string
- Use `msg(str`Template ${variable}`)` for strings with dynamic content
- For buttons/UI elements with limited space, keep translations concise or adjust component styling to handle longer text

### Library Development

```bash
# Build individual libraries
yarn build:api           # @theweave/api
yarn build:elements      # @theweave/elements
yarn build:libs          # all libraries
yarn build:iframes       # applet-iframe and happ-iframe

# Link libraries for hot-reload
yarn link:libs
```

## Architecture

### Electron Application Structure

**Main Process** (`src/main/`):

- `filesystem.ts` - Manages profile directories, app storage, UI/happ assets
- `holochainManager.ts` - Controls Holochain conductor subprocess lifecycle
- `lairKeystore.ts` - Manages lair-keystore subprocess for cryptographic signing
- `index.ts` - IPC handlers for renderer communication (~78 `ipcMain.handle` registrations)
- Uses `@lightningrodlabs/we-rust-utils` for native functionality

**Renderer Process** (`src/renderer/src/`):

- `moss-store.ts` - Central reactive store (groups, applets, tool library)
- `layout/` - View components (group containers, applet frames)
- `applets/applet-host.ts` - Applet iframe lifecycle management
- Built with LitElement and @holochain-open-dev/stores

**Iframes** (`iframes/`):

- `applet-iframe/` - Entry point injected into all applets, creates WeaveClient instance
- `happ-iframe/` - Minimal iframe for happ-only tools (no UI)

### Holochain Integration

**DNAs** (`dnas/`):

- `group/` - Core group management DNA with coordinator/integrity zomes
  - Manages applet registry, agent permissions, custom views
  - Each group has unique network seed (private p2p network)
- Tool DNAs - Provided by applets, installed per group-tool combination
- Applet app IDs are `applet#<lowercase-base64(appletHash)>` (single `#`, no network-seed segment) — see `appIdFromAppletHash` in `shared/utils/src/utils.ts`

**Connections**:

- Admin and app WebSocket ports are **not fixed** — the admin port is `process.env.ADMIN_PORT` or a random free port via `getPort()` (`src/main/holochainManager.ts`), and the app port is assigned by `attachAppInterface`. Do not assume 65432/65433.
- The app interface is created with `allowed_origins: '*'` (`holochainManager.ts`); in packaged builds the admin interface is origin-locked to `moss://admin.*`.

### Workspace Structure

The repository is a yarn monorepo with workspaces:

**`libs/`** - Core TypeScript libraries:

- `api/` - `@theweave/api` - Applet API (WeaveClient, types, messaging)
- `elements/` - `@theweave/elements` - Reusable web components
- `grapesjs/` - Visual editor integration

**`shared/`** - Holochain client libraries:

- `group-client/` - `@theweave/group-client` - Group DNA client
- `tool-library-client/` - Tool discovery/installation
- `types/` - `@theweave/moss-types` - Shared TypeScript types
- `utils/` - `@theweave/utils` - Utility functions

**`crates/`** - Rust utilities (not zomes):

- `moss_helpers/` - Helper functions
- `hrl_locator/` - HRL (Holochain Resource Locator) utilities

**`example/`** - Development test applet:

- `dnas/` - Example forum DNA with posts
- `ui/` - Example applet UI using @theweave/api

### Development Configuration System

Development environments use `weave.*.config.ts` files:

```typescript
defineConfig({
  toolCurations: [
    { url: 'https://...', useLists: ['default'] }
  ],
  groups: [
    {
      name: "Group Name",
      networkSeed: "unique-seed",
      icon: { type: 'filesystem' | 'https', path: '...' },
      creatingAgent: { agentIdx: 1, agentProfile: {...} },
      joiningAgents: [{ agentIdx: 2, agentProfile: {...} }],
      tools: [
        {
          name: "Applet Name",
          instanceName: "Instance",
          registeringAgent: 1,
          joiningAgents: [2]
        }
      ]
    }
  ],
  tools: [
    {
      name: "Applet Name",
      subtitle: "...",
      description: "...",
      icon: ResourceLocation,
      source: {
        type: 'filesystem' | 'localhost' | 'https',
        path: '...' | happPath + uiPort | url
      }
    }
  ]
})
```

**Types of sources**:

- `filesystem` - Load from `.webhapp` file
- `localhost` - Hot-reload mode (separate .happ file + dev server port)
- `https` - Remote URL

### File System Layout

Profile data is rooted at Electron's `userData` path (Linux: `~/.config/org.lightningrodlabs.moss-<breaking-version>/`), then `<breaking-version>/<profile>/` (default profile is `default`). See `FileSystemStore.connect` and the dir assignments in `src/main/filesystem.ts`:

```
<userData>/<breaking-version>/<profile>/
  config/                      # conductor config
  data/                        # everything below lives under data/
    conductor/                 # Conductor SQLite databases
    keystore/                  # lair keystore data
    apps/                      # installed app metadata
    groups/                    # group data
    tools/                     # tool data
    happs/                     # .happ files (by sha256)
    uis/                       # UI assets (by sha256)
    icons/                     # cached tool icons
    feedback/                  # feedback records
    models/                    # downloaded speech models
  logs/                        # Application logs
  chromium/                    # Electron sessionData
```

## Build System

**electron-vite** configuration (`electron.vite.config.ts`):

- Main process: Bundles with external deps excluded (except specific packages)
- Preload: Multiple entry points (admin, splashscreen, walwindow, selectmediasource)
- Renderer: Multiple HTML entry points with Shoelace assets copied

**Rust compilation**:

```bash
RUSTFLAGS="--cfg getrandom_backend=\"custom\"" \
  cargo build --release --target wasm32-unknown-unknown --workspace
```

Zomes are compiled to WASM32 target and packaged into `.happ` files using the `hc` CLI.

## Key Files to Understand

### Entry Points

- `src/main/index.ts` - Main process entry, IPC handlers
- `src/renderer/src/index.ts` - Renderer entry
- `iframes/applet-iframe/src/index.ts` - Applet iframe entry, WeaveClient initialization

### Core State Management

- `src/renderer/src/moss-store.ts` - Central application state
- `libs/api/src/api.ts` - WeaveClient API (what applets use)

### Lifecycle and Views

- `src/renderer/src/layout/views/view-frame.ts` - Applet lifecycle state machine
- `src/renderer/src/applets/applet-host.ts` - Applet iframe hosting

### Holochain Integration

- `src/main/holochainManager.ts` - Conductor management
- `shared/group-client/src/groupClient.ts` - Group DNA client

### Configuration

- `shared/types/src/defineConfig.ts` is the dev-config schema source; the build emits the committed `cli/defineConfig.js`/`.d.ts` via `tsconfig.defineConfig.json`
- `moss.config.json` - the Holochain version, the group-happ version + sha256, `binariesAppendix`, an optional `kitsune2BootstrapSrv` version override, and the feedback URL (not ports or bootstrap URLs). Which release each binary is fetched from — and therefore its filename in `resources/bins` — is not here: it is `binarySources` in `holochain-checksums.json`, applied by `scripts/binary-names.mjs`
- `scripts/asr-catalog-lib.mjs` lists the whisper models Moss offers for download; `yarn update:asr-catalog` regenerates `src/main/asr/modelCatalogData.ts` (checksums and sizes) from the HuggingFace LFS pointers, and `setup:release` runs `yarn check:asr-catalog` so a stale catalog fails the release

## Creating Tools/Applets

Documentation for building Moss tools: https://dev.theweave.social/build/overview.html

**Key requirements**:

- `weave.config.json` - Applet metadata file
- Implement `@theweave/api` interface
- Use `WeaveClient` for Moss integration
- Package as `.webhapp` (UI + .happ bundle)

## Holochain Version Management

The project fetches specific Holochain and lair-keystore binaries from the official `https://github.com/holochain/holochain/releases` (see the URL construction in `scripts/fetch-fns.mjs`). The Holochain version comes from `moss.config.json`; `scripts/fetch-binaries.mjs` / `fetch-hc.mjs` drive the download.

## Common Patterns

### IPC Communication

Main process exposes handlers via `window.electronAPI` in preload scripts. Renderer calls handlers like:

```typescript
window.electronAPI.installAppletBundle(...)
window.electronAPI.signZomeCall(...)
```

### Reactive Stores

Uses `@holochain-open-dev/stores` helpers — the real ones imported by `moss-store.ts` are `lazyLoad`, `asyncDerived`, `derived`, `writable`, `manualReloadStore`, `pipe` (there is no `LazyStore` class):

```typescript
import { lazyLoad, asyncDerived } from '@holochain-open-dev/stores';

const store = lazyLoad(async () => {
  // async initialization
  return data;
});
```

### Applet Communication

Applets connect with `WeaveClient.connect()` and read `client.renderInfo` (populated from `window.__WEAVE_RENDER_INFO__`); host↔applet messaging is the `postMessage` protocol typed by `AppletToParentRequest` in `libs/api/src/types.ts`, dispatched host-side in `src/renderer/src/applets/applet-host.ts`. `WeaveClient` has no `on`/`send` methods.

```typescript
const client = await WeaveClient.connect(appletServices);
const info = client.renderInfo; // discriminated union describing what to render
```

## Release Process

See `moss-docs/RELEASE.md` for release and Holochain update procedures.
