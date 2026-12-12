# User-guide screenshot captures

These specs are **not regression tests**. They drive the built Moss app through
the flows documented in the [moss-user-docs](../../../../moss-user-docs) repo
and write PNGs straight into that repo's `docs/public/screenshots/` directory.

## Running

From the repo root, inside the project's nix shell:

```bash
# builds the app, then runs the screenshots project
yarn capture:screenshots
```

Or, if the app is already built:

```bash
yarn workspace tests capture:screenshots
```

Output goes to `../moss-user-docs/docs/public/screenshots/` by default.
Override with `MOSS_DOCS_SCREENSHOT_DIR=/abs/path`.

## The tour and its consumers

The spec is a tour of the Moss UI. At each capture point it calls `visit` (`tests/e2e/helpers/tour.ts`), and the consumers of the run look at the screen. `MOSS_TOUR_CONSUMERS` selects them, as a comma-separated list.

| Consumer          | What it does at each capture point                                                                                            | Output                                       |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `guide` (default) | Writes one PNG for the user guide.                                                                                            | `../moss-user-docs/docs/public/screenshots/` |
| `theme`           | Switches to the light and then the dark color scheme. In each, it writes a PNG and records what every visible element paints. | `test-results-e2e/theme-audit/`              |

To run the theme consumer:

```bash
yarn tour:theme
```

It writes `light/<name>.png`, `dark/<name>.png` and `report.json`. Override the directory with `MOSS_THEME_AUDIT_DIR=/abs/path`. The report lists:

- `unchanged`: elements whose paint is the same in both schemes. They do not follow the scheme.
- `lowContrast`: text below the WCAG AA contrast ratio in one scheme.
- `unrendered`: custom elements that no capture point rendered. Add a capture point for each, or record why it has none.

The run fails on a finding that `tests/e2e/theme-audit-baseline.json` does not hold: a new low-contrast text in the light scheme, a component that no capture point renders, or a capture point that the run missed. After a fix or a new capture point, update the baseline:

```bash
MOSS_THEME_AUDIT_UPDATE=1 yarn tour:theme
```

The audit does not look inside Tool iframes. It does not know the color behind text that lies on an image or a gradient.

### Theme-only capture points

`screenshots/themeCaptures.ts` holds capture points that the user guide does not show. Each one is a screen or a state that went wrong in a color scheme once. They call `themeShot`, so the guide consumer writes no PNG for them.

| Capture point                                           | What it holds                                                        |
| ------------------------------------------------------- | -------------------------------------------------------------------- |
| `launch-screen`                                         | The launch background and the loading animation                      |
| `install-tool-dialog`                                   | The install dialog of the Tool Library, with its note                |
| `tool-sources`                                          | The curation lists, with their links                                 |
| `group-general-settings`                                | The group ID                                                         |
| `assign-steward`, `assign-steward-date-picker`          | The Steward form and the Vaadin date picker, which opens in the body |
| `group-tool-advanced-settings`                          | A Tool card with Advanced settings open, and a hovered card          |
| `group-tools-to-activate`                               | The To Activate tab of another member, with a hovered Tool           |
| `group-my-profile-dialog`                               | The My Profile dialog of the group                                   |
| `group-peers-button-hover`, `group-tool-selected-hover` | The hover and the selected colors of the group sidebar               |
| `creatable-palette`                                     | Create New Asset, with a hovered card                                |
| `side-panel-debugging`                                  | The side panel, the Debugging Panel and a hovered tab                |
| `join-local-network-announced`                          | The panel after Announce Myself                                      |

When you fix a color problem on a screen that the tour does not reach, add a capture point for it here. The baseline then keeps that screen in every later run, for every color scheme.

## What gets captured

| PNG                                                                                                                                                                                                       | Guide page                |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| `home-screen.png`                                                                                                                                                                                         | install/first-launch      |
| `add-group-dialog.png`, `create-group-dialog.png`, `group-created.png`, `group-context-menu.png`                                                                                                          | groups/creating-a-group   |
| `group-dashboard.png`, `dashboard-palette.png`                                                                                                                                                            | groups/dashboard          |
| `invite-people-dialog.png`, `invite-local-network.png`                                                                                                                                                    | groups/inviting-members   |
| `join-group-dialog.png`, `join-local-network.png`, `join-set-profile.png`, `join-sync-looking.png`, `join-sync-found.png`, `join-sync-connected.png`, `join-sync-synced.png`, `join-sync-unreachable.png` | groups/joining-a-group    |
| `peer-status-panel.png`                                                                                                                                                                                   | groups/peer-status        |
| `group-members-roles.png`                                                                                                                                                                                 | groups/roles-and-stewards |
| `tool-library.png`, `tool-library-on-this-computer.png`, `tool-details-dialog.png`, `tool-installed-in-group.png`                                                                                         | tools/adding-tools        |
| `group-tools-settings.png`                                                                                                                                                                                | tools/tool-settings       |
| `pocket.png`                                                                                                                                                                                              | tools/the-pocket          |
| `settings-language.png`                                                                                                                                                                                   | settings/overview         |
| `settings-services-audio-sources.png`, `settings-services-transcription.png`, `settings-services-local-discovery.png`                                                                                     | settings/services         |
| `profile-global.png`, `profile-per-group.png`                                                                                                                                                             | settings/profiles         |
| `notification-sounds.png`                                                                                                                                                                                 | settings/notifications    |
| `moss-danger-zone.png`, `group-danger-zone.png`                                                                                                                                                           | settings/danger-zone      |

`peer-status-counter.png` and `peer-status-row.png` are hand-made crops of
`peer-status-panel.png`; redo them after a recapture.

## Caveats

- e2e launches use **unpackaged builds**, which run in dev mode and skip the
  production `InitialSetup` / first-run screens. The genuine first-launch setup
  screen must still be captured by hand against a packaged build.
- The welcome screen (Invitation / Local Network / Start a Group) is part of
  that first-run flow, so it is not captured either.
- The run opens Electron windows, so it needs a display. It also sends UDP
  beacons between two agents on this machine for `join-local-network.png`;
  if they do not arrive, that shot shows an empty list and the run goes on.
- The `join-sync-*` shots after the first are posed: the third agent joins an
  empty group, and each later phase is set on the live waiting screen. See
  `captureJoinPhases` in the spec.
- The foyer dictation button is not captured. It needs the Transcription
  switch on and a whisper-server build, which an e2e launch does not have.
- Selectors track `main-0.7`. If a capture fails, the UI moved — fix the
  selector in the spec or the shared helper, same as for the smoke suite.
