# Themes

Status on 2026-12-12: steps 1 to 7 are built on branch `feat/themes`. The branch is stacked on `feat/light-dark-phase-5-shell`. Steps 8 to 12 are not started.

A theme is a named set of colors. A person selects a theme for Moss. A steward selects a theme for a group. Tools receive the theme that applies to them. Curation files offer themes, in the same way that they offer Tools.

This plan starts from a patch by another agent ("Themes: vocabulary 1, ResolvedTheme hint, curation-library ThemeDefinition"). The review of that patch is the next section.

## Review of the patch

The patch adds three things:

- A theme format, `ThemeDefinition`, with one set of color tokens for each color scheme. Token values follow the W3C Design Tokens format.
- A vocabulary of 20 color roles, such as `surface` and `text-muted`. Its version is 1.
- A new UI hint for Tools, `theme`. The Tool iframe writes each role as a CSS custom property, `--weave-color-<role>`.

What is sound, and stays:

- Tools get resolved colors only. The host can change how it computes them, and Tools do not change.
- A Tool needs no script. `background: var(--weave-color-surface, white)` is enough.
- The CSS that the host writes contains only numbers and fixed names. A theme from the network cannot inject CSS.
- An old host ignores the `themes` field of a curation file. An old Tool ignores the `theme` hint.
- The role names are the role names of `tokens.css`. The light and dark mode work made that possible.

What the patch does not cover, and how this plan answers it:

1. Moss uses 29 roles, and the vocabulary has 20. A theme that sets only the 20 leaves nine roles in Moss green. Answer: Moss derives the nine from the 20. A theme can also set them by name. Tools get only the 20.
2. The patch has no host side. Nothing fetches, stores, selects or applies a theme. Answer: steps 2 to 5.
3. The patch does not say where a group keeps its theme. Answer: the group DNA already has `GroupMetaData`, a store that only stewards can write. A group theme is one entry there. The group DNA does not change.
4. A theme is named by its curation URL and its id. The URL changes with each Moss line (`curations-0.16.json`), and a member can be offline. Answer: the user's choice and the group's choice both store the whole theme definition. The name is kept for display and for comparison only.
5. The patch says that a theme with one scheme is allowed, but not what the host does in the other scheme. Answer: a theme applies only in the schemes it has. In the other scheme, the next theme in line applies: the user's theme under a group theme, and the Moss default under both.
6. The patch puts the Moss default theme in `example/themes/` as JSON. A second copy of the colors of `tokens.css` drifts. Answer: the default theme is a module in the renderer. If it differs from `tokens.css`, a test fails. The JSON file is not in the repository.
7. A curation file is data from the network, and a group theme is data from another member. Answer: `parseThemeDefinition` checks the shape and the size (64 kB at most) before Moss uses either.

Limits that this work keeps, on purpose:

- Parts of Moss that do not use role tokens yet do not follow a theme. The theme audit counts them (225 elements on 2026-12-12). They are the same parts that do not follow the dark scheme.
- The Shoelace color scales, the scrollbar color and the home page image belong to Moss, not to the theme.
- Only the main window draws a theme. The other windows (About, pickers, asset windows) draw the Moss default. Tools inside asset windows do get the theme.
- The main window draws the theme at app start, later than first paint.
- A theme holds colors only. Fonts, radii and spacing are not in vocabulary 1.

## Design

### Who decides which theme applies

For each place, the first theme in this list that has the current color scheme applies:

| Place                   | Order                                                           |
| ----------------------- | --------------------------------------------------------------- |
| The Moss window         | the user's theme, then the Moss default                         |
| A group's area          | the group's theme, then the user's theme, then the Moss default |
| A Tool of one group     | the same as that group's area                                   |
| A cross-group Tool view | the same as the Moss window                                     |

A user can turn group themes off in Settings > Appearance. The group theme then drops out of the list for that user.

### The Library and My Themes

The Tool Library is now the Library. It has a Tools section and a Themes section, and later sections can hold group templates and other things.

- The Themes section lists the themes of the active curation files. The library published Dusk and Sand first.
- A user adds a theme from there to My Themes. My Themes always holds the Moss default.
- The picker in Settings > Appearance and the picker in the group settings show My Themes only. A theme in use stays in its picker after the user removes it from My Themes.
- A member does not need a group's theme in My Themes. The group stores the theme.

### Where a theme is stored

- The user's theme: `localStorage`, key `moss-theme`, as `{ source, definition }`. No entry means the Moss default.
- My Themes: `localStorage`, key `moss-my-themes`, as a list of `{ source, definition }`.
- The switch for group themes: `localStorage`, key `moss-use-group-themes`.
- The colors of the user's theme, ready to write: `localStorage`, key `moss-theme-colors`, as `{ light?, dark? }` with one CSS color per Moss role. The main window writes it. No other code resolves a theme before first paint.
- The group's theme: a `GroupMetaData` entry with the name `theme`. Its data is `{ schemaVersion: 1, savedAt, theme }`. `theme` is `{ source, definition }`, or `null` for no group theme. `savedAt` makes each choice a new entry, so that the latest choice wins.

### How a theme is drawn

Moss writes the role colors as inline custom properties, `--moss-color-<role>`. For the user's theme the element is `<html>`. For a group's theme the element is that group's `group-container`. Custom properties inherit through shadow roots, so everything inside follows. The Moss default theme on `<html>` writes nothing, and `tokens.css` applies.

A script in the head of each window writes the stored colors of the user's theme before first paint. The main window then resolves the theme itself and stores the colors again. The other windows only read the stored colors, and follow each change. A window that loads from `file://` cannot read that storage, so the main process gives it the colors in the window URL, next to the color scheme. Group themes are not part of this: only the main window shows a group.

### Modules

| File                                                                | Purpose                                                                                                 |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `libs/api/src/theme.ts`                                             | The format, the vocabulary, `resolveTheme`, `applyThemeToStyle`, `colorTokenFromHex`, `vocabularyTheme` |
| `libs/api/src/ui-hints.ts`                                          | The `theme` hint and its custom properties on the Tool root                                             |
| `src/renderer/src/theme/builtin-themes.ts`                          | The Moss default theme                                                                                  |
| `src/renderer/src/theme/theme-library.ts`                           | Validation, the themes of a curation file, which theme applies                                          |
| `src/renderer/src/theme/moss-roles.ts`                              | The nine roles that only Moss uses, and how each is derived                                             |
| `src/renderer/src/theme/theme-choice.ts`                            | The user's choices and how a theme is written on an element                                             |
| `src/renderer/src/theme/theme-colors-cache.ts`                      | The stored colors of the user's theme, for first paint and for the other windows                        |
| `src/renderer/src/theme/load-library-themes.ts`                     | The themes of the active curation files                                                                 |
| `src/renderer/src/theme/elements/theme-picker.ts`                   | The row of theme cards                                                                                  |
| `src/renderer/src/applets/ui-hints.ts`                              | The hints for one Tool, and the broadcast after a theme change                                          |
| `shared/group-client`                                               | `setGroupTheme`, `getGroupTheme`                                                                        |
| `src/renderer/src/groups/elements/settings/group-theme-settings.ts` | The steward's picker in the group settings                                                              |

## Steps

1. Done. Apply the patch. Add `colorTokenFromHex` and `vocabularyTheme`.
2. Done. The theme library in the renderer: validation, built-in themes, derivation of the Moss roles. Tests make sure that the default theme equals `tokens.css`, and that each built-in theme has readable text.
3. Done. The user's theme: storage, the picker in Settings > Appearance, and the switch for group themes.
4. Done. The group's theme: storage in group metadata, the picker in the group settings (now in the Appearance tab), and the themed group area.
5. Done. Tools: each Tool gets the theme of its group at load, and again after each change of theme or color scheme.
6. Done. The window frame, the border of the selected group's icon and the notch between them take the frame color of the group's theme. The example Tool uses `--weave-color-*` and shows the theme it received.
7. Done. The Library with a Themes section, and My Themes as the source of both pickers.
8. Done. The curation file of the library has Dusk and Sand in its `themes` field (weave-tool-curation PR 228). Moss carries only its default theme. With no curation file in reach, the Themes section says that no themes could be loaded. The e2e fixture curation serves the same two themes from `tests/e2e/fixtures/curation-themes.json`.
9. Done in part. The four `@theweave/elements` components that draw a color use `--weave-color-*`, with their earlier colors as fallbacks. Open: document the roles for Tool developers at the next release, and update the user guide ("Tool Library" is now "Library").
10. Done. The tour draws each capture point a third time, in the light scheme with a loud test theme. The report lists each element that looks the same as in the Moss default (`ignoresTheme`), and counts them per component (`ignoresThemeByComponent`). The list is a report and not a gate, like the list of elements that do not follow the scheme. First result, over 65 capture points: 748 elements do not follow the theme. Most are inside components of other libraries: the Vaadin date picker (126), and the Shoelace popup, details, switch, icon, button, input and dialog (about 300), which take their colors from the Shoelace scales and not from the Moss roles. That shows as body text, tab labels and switch labels that stay near black on a themed surface. The largest Moss components are `looking-for-peers` (82), `moss-profile-prompt` (24) and `applet-settings-card` (19). The theme cards (`moss-theme-picker`, `moss-library-themes`, 94) show the colors of other themes on purpose. Done on 2026-12-13: where a theme of the user or of a group is drawn, the Shoelace scales come from the roles (`theme/shoelace-roles.ts`), and the Moss default keeps the scales of the Shoelace theme. That took the count from 874 to 661. What remains is mostly the Vaadin date picker (about 130), `looking-for-peers` (82) and the theme cards, which show other themes on purpose. The baseline no longer holds the day cells of the date picker, because they differ from day to day and made the tour fail on a new date.
11. Done. The user's theme is drawn before first paint, and in the other windows.
12. The theme editor: see `plans/theme-editor.md`.
13. Later: upload of a theme to a curation file, non-color tokens in vocabulary 2, the group's theme in a window other than the main one.

## Tests

- `libs/api/src/theme.test.ts`: color conversion, aliases, cycles, the custom properties on the Tool root.
- `src/renderer/src/theme/theme-library.test.ts`: validation, curation files, the built-in themes, the order of themes, storage, the properties Moss writes.
- `src/renderer/src/theme/theme-colors-cache.test.ts`: the stored colors, and the head script of every window writes what the module writes.
- `scripts/elements-theme.test.ts`: the elements name only vocabulary roles, each with a fallback.
- `scripts/theme-tokens.test.ts`: the Moss default theme equals `tokens.css` in both schemes, for all 29 roles.
- The tour has three new capture points. `library-themes` adds a theme to My Themes in the Library. `settings-appearance-theme-dusk` selects a theme as the user. `group-theme-dusk` selects a theme as a steward. Each makes sure that Moss wrote the theme on the right element, and each sets the default back.
