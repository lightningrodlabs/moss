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

## What gets captured

| PNG | Guide page |
|-----|-----------|
| `home-screen.png` | install/first-launch |
| `add-group-dialog.png`, `create-group-dialog.png`, `group-created.png`, `group-context-menu.png` | groups/creating-a-group |
| `group-dashboard.png`, `dashboard-palette.png` | groups/dashboard |
| `invite-people-dialog.png`, `invite-local-network.png` | groups/inviting-members |
| `join-group-dialog.png`, `join-local-network.png`, `join-set-profile.png`, `join-sync-looking.png`, `join-sync-found.png`, `join-sync-connected.png`, `join-sync-synced.png`, `join-sync-unreachable.png` | groups/joining-a-group |
| `peer-status-panel.png` | groups/peer-status |
| `group-members-roles.png` | groups/roles-and-stewards |
| `tool-library.png`, `tool-library-on-this-computer.png`, `tool-details-dialog.png`, `tool-installed-in-group.png` | tools/adding-tools |
| `group-tools-settings.png` | tools/tool-settings |
| `pocket.png` | tools/the-pocket |
| `settings-language.png` | settings/overview |
| `settings-services-audio-sources.png`, `settings-services-transcription.png`, `settings-services-local-discovery.png` | settings/services |
| `profile-global.png`, `profile-per-group.png` | settings/profiles |
| `notification-sounds.png` | settings/notifications |
| `moss-danger-zone.png`, `group-danger-zone.png` | settings/danger-zone |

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
