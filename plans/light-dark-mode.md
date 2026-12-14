# Light/dark mode for Moss

Status: plan, not started. Branch `feat/light-dark-mode`, worktree `../moss-light-dark-mode`, based on `main` at `900c14c4` (2026-12-10).

The full per-value and per-file color list is in [light-dark-mode-color-inventory.md](light-dark-mode-color-inventory.md).

## Goal

Moss draws its own UI in a light or a dark color scheme. The user selects `System`, `Light` or `Dark`.
Every Moss window follows the selection, and Tools receive it as a hint.

The same work removes hand-coded copies of buttons, dialogs, inputs, cards and tabs.
After the work, a component gets its colors and its standard widgets from one shared definition.

## Non-goals

- A redesign of the light theme. The light theme stays pixel-identical until a phase states a change.
- Dark mode inside Tools. Moss sends the hint. Each Tool makes its own decision to follow the hint or not.
- User-defined themes or per-group themes. The token layer makes them possible later.

## What the code does today

All numbers come from the scan in the inventory file.

| Fact | Number |
|---|---|
| Files with literal colors | 101 |
| Literal color uses in color properties | 767 |
| Distinct literal values | 248 |
| `--moss-*` tokens defined | 14, all in `shared-styles.ts` |
| Inline `style="..."` attributes that set a color | 106 |
| Colors set from TypeScript, outside `css` blocks | 19 |
| Lit components in the renderer | 134 |
| Style files that do not import `mossStyles` | 26 |
| Raw `<button>` elements | 183, in 64 files |
| Files that use a `moss-button*` class | 40 |
| `<moss-dialog>` uses / `<sl-dialog>` uses | 28 / 14 (11 files) |

Problems that block a second color scheme:

1. The tokens are named by hue (`--moss-main-green`, `--moss-dark-button`, `--moss-purple`). A hue name cannot change value in dark mode without becoming false. The tokens need names that state the role.
2. `mossStyles` defines the tokens on `:host`. Each component that imports it defines them again in its own shadow root. A scheme switch needs one definition on `:root`, which shadow roots inherit.
3. The neutral colors are literals: `white` 118 uses, `black` 69, `#fff` 54, `#ffffff` 11, `#000` 11. Each of them serves several roles (text, surface, border, icon fill), so a search-and-replace cannot fix them. Each use needs a role decision.
4. The Shoelace scale overrides (`--sl-color-primary-*`, `-secondary-*`, `-tertiary-*`) are in `index.html` (38 lines), and `splashscreen.html` has its own copy (12 lines). Only `light.css` from Shoelace is loaded, in four HTML files.
5. Three variable names are used but never defined: `--moss-gray-green` (`agent-permission-button.ts`), `--moss-white` (`shared-styles.ts`) and `--sl-color-secodary-*` (`main-dashboard.ts`, a spelling error).
6. `shared-styles.ts` defines `.moss-input` twice and `.moss-input-no-label` twice. Four files define a shared class again locally (`tab-group.ts`, `moss-create-profile.ts`, `main-dashboard.ts`, `feedback-issue-card-styles.ts`).
7. Six HTML entry points exist (`index`, `about`, `walwindow`, `splashscreen`, `screenarea`, `selectmediasource`). Each sets its own colors. The splash `BrowserWindow` has a fixed `backgroundColor`.
8. Image files hold fixed colors: `pocket_black.png`, `pocket_white.png`, `moss-m.svg`, `moss-m-white.svg`, and inline SVG with `fill="black"` (5), `fill="white"` (5), `fill="#151A11"` (5).
9. `@theweave/elements` (`libs/elements`) runs inside Tools and holds its own literals (`wal-embed.ts` has 12).

Where the literals are, by renderer directory:

| Directory | Literal colors | Files |
|---|---|---|
| `self/home` | 163 | 6 |
| `groups/elements` | 142 | 22 |
| `shared-styles.ts` | 67 | 1 |
| `app/debugging-panel` | 58 | 6 |
| `assets/pocket` | 40 | 9 |
| `app/navigation` | 33 | 5 |
| `app/main-dashboard.ts` | 30 | 1 |
| `tool-library` | 44 | 7 |
| `app/design-feedback` | 23 | 5 |
| other | about 100 | about 40 |

`welcome-view.ts` alone holds 120.

### Related work in progress

The uncommitted `feat/ui-hints` changes in the main checkout add `UiHints.colorScheme` to `@theweave/api`.
The host sends it to each Tool iframe, and the iframe mirrors it to `data-weave-color-scheme` on the Tool root.
The host value is the constant `MOSS_COLOR_SCHEME = 'light'` in `src/renderer/src/applets/ui-hints.ts`.
This plan needs that work merged before Phase 2. Phase 2 replaces the constant with the live value.

## Design

### Tokens in two layers

One new module, `src/renderer/src/theme/`, owns every color.

- Palette layer: the raw values, private to the module (`--moss-palette-green-100`, ...). Components never use them.
- Semantic layer: role names. Components use only these.

Electron 42 supports the CSS `light-dark()` function, so each semantic token is one line:

```css
:root {
  color-scheme: light dark; /* the scheme attribute narrows this to one */
  --moss-color-surface: light-dark(#ffffff, #1c251e);
}
:root[data-moss-color-scheme='light'] { color-scheme: light; }
:root[data-moss-color-scheme='dark']  { color-scheme: dark; }
```

`color-scheme` also switches native scrollbars and form controls, which no token reaches.

Draft semantic set. The light values are the current ones. The dark values are a first draft from the dark greens that Moss already uses, and need design review (see "Decisions").

| Token | Role | Light (today) | Dark (draft) |
|---|---|---|---|
| `--moss-color-app-bg` | window background | `#e0eed5` | `#151a11` |
| `--moss-color-surface` | cards, dialogs, inputs | `#ffffff` | `#1c251e` |
| `--moss-color-surface-raised` | menus, tooltips, popovers | `#ffffff` | `#26322a` |
| `--moss-color-surface-sunken` | fields, wells | `#f4f4f4` | `#10140d` |
| `--moss-color-surface-hover` | row and item hover | `#f4fed6` | `#324d47` |
| `--moss-color-text` | main text | `#151a11` / `black` | `#e0eed5` |
| `--moss-color-text-muted` | secondary text | `#666`, `#757575` | `#b7c3b0` |
| `--moss-color-text-subtle` | placeholders, hints | `#999`, `rgba(0,0,0,0.4)` | `#85907f` |
| `--moss-color-text-on-accent` | text on accent and on strong buttons | `white` | `#151a11` |
| `--moss-color-border` | default border | `#ddd`, `#e8e8e8` | `#324d47` |
| `--moss-color-border-strong` | input hover and focus border | `#151a11` | `#bac9af` |
| `--moss-color-button-bg` | primary button | `black` | `#e0eed5` |
| `--moss-color-button-bg-hover` | primary button hover | `#455b36` | `#f4fed6` |
| `--moss-color-accent` | selection, focus ring, links | `#7461eb` | `#9d90f7` |
| `--moss-color-accent-subtle` | accent tint background | `#e6e3fc` | `#2d2941` |
| `--moss-color-success` | ok, synced | `#2e7d32` | `#89d6aa` |
| `--moss-color-warning` | warning | `#e65100` | `#ffb86b` |
| `--moss-color-danger` | error, destructive | `#c44` | `#ff8a8a` |
| `--moss-color-overlay` | dialog backdrop | `#324d4781` | `#000000a0` |
| `--moss-color-shadow` | box shadows | `rgba(0,0,0,0.15)` | `rgba(0,0,0,0.6)` |

Phase 1 fixes the final list. The rule for a new token: if a role exists that no current token states, add a token. If not, use a current one.
The 248 literal values collapse to about 25 tokens. Near-duplicates (`#f5f5f5`, `#f5f5f3`, `#f4f4f4`, `#e4e4e4`, `#e5e5e5`) become one token each, which is a small visible change in light mode. Each such merge is listed in the PR that makes it.

The current hue names stay until Phase 6 removes them. Each points at one fixed palette value (`--moss-main-green: var(--moss-palette-green-100)`), not at a role token. A component that is not migrated then stays fully light in dark mode. If a hue name followed a role token, such a component switches only in part, and its text can become unreadable.

### Shoelace and third-party elements

- Load both Shoelace themes. The resolved scheme sets the `sl-theme-dark` class on `<html>`.
- Move the Moss overrides of the `--sl-color-*` scales out of `index.html` and `splashscreen.html` into the theme module, with a dark set. Shoelace reverses its scales in dark mode, so the Moss overrides must do the same.
- `@holochain-open-dev/elements` and `profiles` style themselves from Shoelace variables. They are expected to follow. The runtime audit (below) measures it. No assumption.

### Scheme selection

- Preference: `system | light | dark`. The default is `light` while the setting is experimental, and `system` from Phase 6. Store it in the same place as the locale.
- The main process sets `nativeTheme.themeSource` from the preference. `prefers-color-scheme` then gives the resolved scheme in every Moss window and in every Tool iframe.
- A small inline script in the `<head>` of each HTML entry sets `data-moss-color-scheme` before first paint. The windows get a matching `backgroundColor`. This prevents a white flash.
- The setting is a new section in Moss settings, next to `language-settings.ts`, built from the existing `mode-switch` classes.
- A change of the preference calls `MossStore.broadcastUiHintsChange`, so open Tools get the new `colorScheme`.

### Shared widgets

One definition for each widget, in the theme module or `shared-styles.ts`, built only from semantic tokens:

| Widget | Shared definition | Work |
|---|---|---|
| Button | `moss-button`, `moss-button-secondary`, `moss-button-icon`, `moss-mini-button-*`, `moss-hover-icon-button` | 183 raw `<button>`: move each to a shared class or record why it is special (`icon-btn`, `cancel-btn`, `capture-btn`, `feedback-btn`, ...). If the audit shows the need, add a text or link variant. |
| Dialog | `<moss-dialog>` | 14 `<sl-dialog>` in 11 files: move to `moss-dialog`, see "Dialog findings". |
| Input | `moss-input`, `moss-input-no-label` | Remove the duplicate blocks. |
| Card | `moss-card` | Replace local `background: white` panels with a radius and shadow. |
| Tabs | `tab-bar`, `tab`, `tab-selected` and `ui/tab-group.ts` | One definition. |

`shared-styles.ts` is 536 lines. Split it by concern during Phase 1: `theme/tokens.ts`, `theme/shoelace.ts`, `styles/buttons.ts`, `styles/dialog.ts`, `styles/inputs.ts`, `styles/layout.ts`. `mossStyles` stays as the array that exports them all, so imports do not change.

## Verification

Three checks. Each answers a different question.

### 1. Static check: is a color written outside the theme?

`scripts/check-colors.mjs`, with unit tests, run by `yarn test:unit` and CI.

- It reports each literal color outside the theme module: hex, `rgb()`, `hsl()` and named colors.
- It reads `css` blocks, `style` attributes, SVG attributes and HTML files.
- It reports each `var(--moss-*)` and `var(--sl-*)` name that has no definition.
- It reports each semantic token that lacks a light or a dark value.
- It compares against a committed baseline file (`scripts/color-baseline.json`: file, count). A file can only go down. The baseline starts at today's 101 files and ends empty.
- An explicit ignore comment covers the few real exceptions (for example the screen-area picker overlay, brand logos).

It also writes the inventory, which replaces the snapshot file in this directory.

### 2. Runtime audit: did each rendered element change, and can it be read?

This is the programmatic proof that everything is touched. It runs inside the Electron e2e test setup.

At each capture point, in light and then in dark:

1. Walk the DOM from `document.body` through every open shadow root. Skip Tool iframes.
2. For each visible element, record its path, tag and rect.
3. Record its computed `color`, `background-color`, `fill`, `stroke`, `box-shadow`, `outline-color` and the four border colors.

Then compare the two records and report:

- Unchanged paint: an element with a visible background, border or text whose colors are the same in both schemes. Allowed entries are in a short list with a reason (accent, status dots, group icons, user avatars, tool icons).
- Low contrast: text against its effective background below 4.5:1 in either scheme (3:1 for large text and icons).
- Coverage: the set of custom element tags seen across all capture points, compared with the 134 `@customElement` names in the renderer. A component that no capture point renders is reported.

The report is a JSON file and a summary count. The check fails on a new entry against a committed baseline, the same way as the static check.

The scheme switch inside the test run is `page.emulateMedia({ colorScheme })` with the preference on `system`. No relaunch is needed, so one run covers both schemes.

### 3. Screenshots in both schemes

The capture points also write a PNG for each scheme. A contact sheet (light and dark side by side per capture point) is the review surface for a person. Compare the Phase 1 output with the output from before the change, pixel by pixel. The difference must be zero. That proves that the token layer changes nothing in light mode.

### Changes to the screenshot branch

`docs-screenshots` drives 37 capture points for the user guide and writes into `moss-user-docs`. It does not need to stay the owner of the driving code.

1. Rebase `docs-screenshots` on `main` (merge base today is `b6e38ecc`).
2. Move the driving code to `main` as a "UI tour": the helpers in `tests/e2e/helpers/` and the flow functions in `guide-captures.spec.ts` (1158 lines, to be split by area). Each flow calls `visit(name)` at its capture points.
3. `visit` takes a list of consumers. The guide capture consumer writes one PNG, as today. The theme consumer runs the audit and writes the two PNGs.
4. `docs-screenshots` keeps only what is specific to the guide: names, crops, arrows, the output directory.
5. Add capture points until the coverage report is empty or each gap has a reason. Known gaps today:
   - `self/home`: welcome view feed, notification cards, activity view. This is the largest literal count.
   - `app/debugging-panel`.
   - Foyer stream, asset view, WAL window (`walwindow.html`), creatable palette and panel, tag selection dialog, search results, custom views, cross-group view, curation list manager.
   - Startup and error UI in `moss-app`, the screen-area picker, the media source picker.
   - States: hover, focus, disabled, selected, error. Each widget in the shared set gets one capture point that poses these states.
6. The first-run screens need a packaged build and stay a manual check in both schemes.

The tour does not gate CI at first, because it is slow and needs a display. Run it on demand and before each phase merges. Decide on a nightly run after it is stable.

## Phases

Each phase is one or more PRs to `main`. Each starts from a failing test or a failing check.

### Phase 0: checks first (no visual change)

- `scripts/check-colors.mjs` with unit tests, the baseline file, and the CI step.
- Fix the three undefined variable names.

Done when: if a file gains a literal color, CI fails.

Status on 2026-12-10: built in the worktree, not committed.

- `scripts/check-colors-lib.mjs` and `scripts/check-colors.mjs`, with 16 unit tests. `yarn check:colors` runs the check.
- `scripts/color-baseline.json` holds 858 literal colors in 105 files. The script reads more places than the first snapshot did, so the numbers are higher.
- The `unit-and-typecheck` job in `test.yaml` runs the check.
- `--moss-gray-green` is now `--moss-grey-green`. The focus outline of the permission button now shows.
- `--moss-white` had no definition, so its fallback `#fff` is now the value.
- The two `--sl-color-secodary-*` borders on `.asset-viewer` never drew. They are removed, so the look stays the same.
- The check for a token that lacks a light or a dark value waits for Phase 1, because no theme module exists yet.

### Phase 1: token layer (light mode stays pixel-identical)

- Create `theme/` with the palette and semantic layers, light values only.
- Define the tokens on `:root`. Load the theme in all six HTML entries. Remove the `:host` definitions.
- Keep the hue names as aliases.
- Move the Shoelace overrides from `index.html` and `splashscreen.html` into the theme.
- Split `shared-styles.ts`. Remove the duplicate `.moss-input` blocks.

Done when: the tour screenshots before and after have zero pixel difference.
This needs the tour, so Phase 3 step 1 and 2 run before or with this phase.

Status on 2026-12-10: built on branch `feat/light-dark-phase-1`, not committed.

- `theme/tokens.css` holds the palette, 20 role tokens and the 14 hue names. All six windows load it.
- `theme/shoelace.css` holds the Shoelace scales. `index.html` and `splashscreen.html` load it. The other four windows keep the Shoelace default scales for now, because a change there is visible. Phase 5 step 8 decides on them.
- `shared-styles.ts` is now seven files in `styles/`, in the same rule order. The `:host` block keeps the Shoelace settings that are not colors.
- The baseline went from 858 to 795 literal colors.
- `scripts/theme-tokens.test.ts` makes sure that each hue name keeps its old value.
- Proof so far: a script loaded each window's CSS in Chromium, before and after the change. It read every custom property and the full computed style of each shared class inside a component. All values are equal in all six windows.
- Tour proof: the light screenshots of this branch against two tour runs of `main`. 27 of 45 are identical pixel for pixel. The other 18 differ only where two runs of `main` also differ: generated avatars, invite links, and the online peer count in the sidebar. No difference comes from a style.
- Found, not fixed: `.moss-input::part(base)` has `border: 1px solid --moss-grey-light`, which lacks `var()` and never draws. Phase 4 decides on it.

### Phase 2: scheme selection and dark values

Needs `feat/ui-hints` merged.

- The preference, `nativeTheme.themeSource`, the root attribute, the pre-paint script, window background colors.
- Dark values for all tokens and for the Shoelace scales. Load the Shoelace dark theme.
- The settings section and its strings in all eight locales.
- Replace `MOSS_COLOR_SCHEME` with the resolved scheme, and broadcast changes to Tools.
- Unit tests: preference to resolved scheme, persistence, hint broadcast.

The setting is labeled experimental until Phase 5 ends. Dark mode is incomplete during that time by design.

Status on 2026-12-11: built on branch `feat/light-dark-phase-2`. It differs from the design above in four places.

- Dark values are selected by `:root[data-moss-color-scheme='dark']`, not by `light-dark()`. `light-dark()` needs `color-scheme: dark` on the root, which makes the default text color light. Components that are not migrated set no text color, so their text becomes unreadable on their white panels. Phase 6 can move to `light-dark()` and `color-scheme` once every component sets its colors.
- The default is `light` while the setting is experimental, so the release does not draw a half-dark Moss for users whose system is dark. Phase 6 changes `DEFAULT_COLOR_SCHEME_PREFERENCE` to `system`. Eric agreed to this on 2026-12-11.
- `nativeTheme.themeSource` changes only after the user picks a scheme. Until then, Tools see the system scheme, as before this work.
- The Shoelace dark theme and the window background colors wait for Phase 4. A dark Shoelace control inside a light Moss panel is harder to read than a light one.

What it does:

- Settings > Appearance offers System, Light and Dark, with an experimental note. The strings are in all eight locales.
- The choice is stored under `moss-color-scheme` in `localStorage`. A script in the head of every window sets `data-moss-color-scheme` before first paint. `theme/color-scheme.ts` keeps every window in step with the choice and with the system.
- `UiHints.colorScheme` is the scheme Moss draws now, and a change is broadcast to open Tools.
- `tokens.css` has a dark palette and a dark value for each role. Hue names keep their light values. A unit test makes sure that each role has a dark value and that dark text pairs reach their contrast minimum.
- The theme audit selects System through the Moss setting, then switches the emulated system scheme. If Moss did not draw the scheme that the audit asked for, the audit fails.
- Tour result: 46 capture points. The dialog backdrop now follows the scheme, because it is the only part that uses a role token so far. 1006 elements do not follow yet, and 11 texts have low contrast in the dark scheme.

### Phase 3: tour and runtime audit

1. Rebase `docs-screenshots`. Move the tour to `main`.
2. Before/after pixel comparison tool.
3. The audit consumer, its allow list and its baseline.
4. New capture points for the gaps.

Done when: the coverage report lists no component without a reason, and the audit baseline is committed.

Status on 2026-12-10: steps 1 and 3 are built on branch `feat/ui-tour`.

- The capture code from `docs-screenshots` is on this branch. `docs-screenshots` keeps only its Help menu link after a rebase.
- `tests/e2e/helpers/tour.ts` has `visit` and the consumer selection (`MOSS_TOUR_CONSUMERS`). The `guide` consumer writes the user-guide PNGs as before. The `theme` consumer writes a PNG per scheme and the audit report. `yarn tour:theme` runs it.
- `tests/e2e/helpers/themeAuditReport.ts` holds the comparison, with unit tests in `scripts/theme-audit-report.test.ts`.
- First real run, local, with the theme consumer: 45 capture points in both schemes, 4.8 minutes, one test passed. The optional `settings-feedback` capture was skipped because its element was not found.
- Report of that run: 1009 painted elements are the same in both schemes. That is the expected start, because no dark values exist yet. 11 texts have low contrast in the light theme today. 57 of the renderer and library components were never rendered.
- Five local runs gave the same 45 capture points, the same 57 components and the same low-contrast texts. Each took 4.6 to 4.8 minutes.
- `tests/e2e/theme-audit-baseline.json` holds the 10 low-contrast texts of the light scheme and the 57 components. A run fails on a finding that the file does not hold. `MOSS_THEME_AUDIT_UPDATE=1` writes the file anew.
- The baseline names an element by tags and positions only. Ids hold hashes that differ per run, and classes change with state.
- Still open: the before/after pixel comparison tool and capture points for the 57 components. Also open: the split of the 1158-line spec, and a baseline for the elements that do not follow the scheme. That last one waits for Phase 2, because it needs a dark scheme to compare.

### Phase 4: shared widgets

- Rebuild the shared button, dialog, input, card and tab styles from semantic tokens.
- Add the widget state capture points.

Done when: the shared widgets pass the audit in both schemes.

Phase 4 is three PRs:

- 4a: the Shoelace dark theme, the Moss Shoelace scales in dark, the main window background, and the shared classes in `styles/` built from role tokens.
- 4b: the 14 direct `<sl-dialog>` uses move to `<moss-dialog>`, which gets a `footer` slot and a mode that the user cannot close.
- 4c: the raw `<button>` elements move to the shared classes.

State of 4a (branch `feat/light-dark-phase-4`):

- New roles, each with its former light value: `surface-muted` and `border-subtle` (`#e8e8e8`), `control-hover` and `focus-ring` (`#e0eed5`), `button-bg-disabled` (`#4c6a39`). Their dark values are drafts from the dark palette.
- Values merged into a role, a small visible change in light mode: black text to `text` (`#151a11`), the secondary button border `#334128` to `border-strong` (`#151a11`), its hover `#f2ffd8` to `surface-hover` (`#f4fed6`), the dialog dots `#d9d9d9` to `border` (`#dddddd`), the mini button hovers `#a5a5a5` and `#7a7a7a` to `surface-hover` and `button-bg-hover`, and the tab focus background `#2d2941` to `accent-subtle`.
- The sidebar button stays on hue names. It sits on the app shell, which Phase 5 migrates.
- The Shoelace dark theme sets `color-scheme: dark`. `tokens.css` sets it back to `light` on `<html>`, because components that are not migrated set no text color.
- If a shared widget style uses a literal color or a hue name, `scripts/shared-styles.test.ts` fails.
- Tour, compared with the Phase 2 run: the elements that paint the same in both schemes went from 1006 to 307. Texts with low contrast in dark went from 11 to 111. Light screenshots differ by the listed merges (mostly dialog text, black to `#151a11`) and by the usual noise (avatars, animations).
- Most of the 111 come from one pattern. A shared container (dialog, tooltip, card) is dark and sets light text. A component inside it that is not migrated paints a light background and inherits that text. Phase 5 removes these area by area. The audit count is the progress measure.

State of 4b (branch `feat/light-dark-phase-4b`):

- The count was 13 uses in 10 files, not 14. The 14th was the `sl-dialog` inside `moss-dialog` itself.
- `moss-dialog` has a `footer` slot. If the slot is empty, it is hidden. It aligns its actions to the end.
- `moss-dialog` has a `no-close` attribute. With it, the dialog has no close button, and Escape and the overlay do nothing. The loading dialog uses it.
- The close button of `moss-dialog` goes through the `sl-request-close` event of Shoelace, as Escape and the overlay do. A guard of the caller (for example, "do not close while leaving the group") now also stops the close button.
- After the animation ends, `show()` and `hide()` resolve. The feedback dialog waits for `hide()` before the screen capture.
- Two dead parts were removed instead of migrated: the `creatable-panel` element (never rendered, its `CreatableInfo` type moved to `creatable-view.ts`) and the creatable selection dialog in `creatable-palette.ts` (its state was never set).
- The splash screen window is never created, but its dialog was migrated anyway. The removal of the splash screen is a separate cleanup, because it touches the main process, the preload and the build files.
- The foyer info dialog lost its fixed yellow panel and takes the surface color of the scheme.
- If a renderer file other than `moss-dialog.ts` renders an `sl-dialog`, `scripts/dialogs.test.ts` fails.
- The tour has a new capture point, `foyer-info-dialog`. No element inside the dialog is in the audit findings in either scheme. The totals did not change: 307 elements do not follow the scheme, and 122 texts have low contrast (11 light, 111 dark).
- A test page in Chrome showed the footer, `no-close`, the close guard and the awaited `hide()`. The tour does not reach the feedback dialog, because its optional capture step fails on every run since the tour started.

### Phase 5: migration by area

One PR per row, in this order. The order follows the literal count, after the shell that frames everything else.

1. App shell: `main-dashboard.ts`, `app/navigation`, `moss-app.ts`.
2. `self/home` (start with `welcome-view.ts`).
3. `groups/elements` (two or three PRs: dashboard and home, settings and members, sync and peer status).
4. `assets/pocket`, `layout/views`, `assets/*`.
5. `tool-library`, `applets/elements`.
6. `self/settings`, `app/design-feedback`, `app/dialogs`, `ui`.
7. `app/debugging-panel`.
8. Small windows: `about`, `walwindow`, `splashscreen`, `screenarea`, `selectmediasource`.
9. `@theweave/elements` (`libs/elements`): tokens with fallback values, driven by `data-weave-color-scheme`. This is a library release.

In each PR:

- Replace each literal with a semantic token. Decide the role per use.
- Replace hand-coded widgets with the shared ones.
- Move inline `style` colors and TypeScript-set colors to classes or tokens.
- Lower the static baseline for those files to zero.
- The audit report for that area has no unchanged-paint or low-contrast entry.
- The light screenshots differ from the previous ones only where the PR lists an intended merge of near-duplicate values.

### Phase 6: assets and cleanup

- Images: inline SVG to `currentColor`. Replace the black and white PNG pairs with one SVG, or select by scheme.
- Example Tool: follow the hint, as the reference for Tool authors. Update the developer docs.
- Remove the hue aliases. The static baseline is empty, so the check is strict.
- Remove the experimental label. Recapture the user guide. Add the setting to the guide.

## Risks

- A Tool that ignores the hint shows a light page in a dark frame. Moss keeps a neutral frame around the iframe. No forced inversion.
- `nativeTheme.themeSource` also changes `prefers-color-scheme` inside Tool iframes. A Tool that already follows the media query switches at once. This is wanted, and the release notes state it.
- Third-party elements that hard-code colors do not follow. The audit lists them. Each gets a token override through `::part` or a replacement.
- Phase 5 is large. The ratchet baseline and the area order let it stop at any PR with `main` in a working state.
- The dark palette is a draft. Contrast failures in the audit feed back into the token values, not into components.

## Decisions

Made on 2026-12-10:

- The default preference is `system`. Changed on 2026-12-11, see below.
- `@theweave/elements` is part of the first release. Its work moves from Phase 6 to Phase 5, after the app shell.
- All direct `<sl-dialog>` uses move to `<moss-dialog>`. See "Dialog findings".

Made on 2026-12-11:

- The default preference is `light` while the setting is experimental. Phase 6 changes it to `system`.

Open:

1. The dark palette. The draft is in [light-dark-mode-palette.html](light-dark-mode-palette.html) for design review. The page has a sample screen, a contrast table and editable values. The review changes values only.
2. The CI schedule for the tour. See "CI data for the tour".

## Dialog findings

`<moss-dialog>` wraps `<sl-dialog no-header>`. It adds a close button, a title slot, a padded content slot, a 20px panel radius and a reactive `open` property.

The 14 direct `<sl-dialog>` uses have no design reason to differ. They are older code with the Shoelace default look.

| Use | File | Difference from `moss-dialog` | Action |
|---|---|---|---|
| Select group | `app/dialogs/select-group-dialog.ts` | None in intent. It puts the `moss-dialog` class on a raw `sl-dialog`. | Move |
| Tag selection | `assets/asset-tags/tag-selection-dialog.ts` | Same as above. | Move |
| Delete custom view | `custom-views/elements/custom-view-summary.ts` | Shoelace header and `footer` slot for the action button. | Move, needs footer slot |
| Leave group | `groups/elements/looking-for-peers.ts` | `footer` slot. Blocks close during the leave call. | Move, needs footer slot |
| Submit feedback | `app/design-feedback/feedback-dialog.ts` | Shoelace header. Handles `sl-request-close`. | Move |
| Creatable: tool choice, create view, selection | `assets/creatables/creatable-panel.ts` (3) | Shoelace header. | Move |
| Creatable: create view, selection | `assets/creatables/creatable-palette.ts` (2) | Copies of the two in `creatable-panel.ts`. | Move, and share one copy |
| Loading | `app/dialogs/loading-dialog.ts` | Cannot be closed by the user. No close button. | Move, needs a no-close option |
| Foyer info | `groups/elements/foyer-stream.ts` | Yellow panel (`#f0f59d`), a one-time style. | Move, with a note variant or a token |
| Splash settings | `splashscreen.ts` | In the splash window. | Make sure that the window is still in use. If not, delete it. |

`moss-dialog` needs two small additions for this: a `footer` slot and a property that removes the close button and blocks close requests.
`sl-request-close` and `sl-hide` are composed events, so callers still receive them through `moss-dialog`.
This work is part of Phase 4.

## CI data for the tour

Facts from the last 40 runs of the `e2e` workflow (8 to 10 December 2026):

- A successful run takes 8 to 14 minutes. That is the build plus the 11 smoke specs on one `ubuntu-22.04` runner.
- The repository is public, so GitHub-hosted Linux minutes cost no money. The cost is the wait and the upkeep of selectors.
- The `slow` project already runs on a weekly schedule (Monday 06:00 UTC), on release branches and on manual dispatch.
- The tour took 4.8 minutes in its first local run with the theme audit, after the build. Its test timeout is 15 minutes. It launches two or three agents and waits for peer discovery, like the `slow` project.
- With the audit, each capture point does two scheme switches and two DOM walks. The expected addition is a few seconds per capture point.

Proposal:

1. Add the tour as a job in `e2e.yaml` on the same triggers as `slow`: weekly, release branches, manual dispatch.
2. During Phase 4 and Phase 5, also run it on pull requests that change `src/renderer/**` or `libs/elements/**`. Those are the PRs that the audit baseline protects.
3. After Phase 6, remove the pull request trigger and keep the weekly run.

Phase 3 measures the real duration and the failure rate over ten runs. If a run takes more than 20 minutes or fails without a code change, change the proposal.
