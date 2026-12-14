# Theme editor

Status on 2026-12-13: steps 1 to 14 are built on the branch `feat/themes`. Step 15 comes later. The section "Build status" at the end has the details. It follows `plans/themes.md`, where steps 1 to 7 are done. Step 12 of that plan names an editor, a contrast warning and "a member adds the group's theme to My Themes".

The editor must do four things:

1. Clone a theme.
2. Edit the colors in a floating dialog, with immediate effect.
3. Export and import the tokens in the format that professional color tools use.
4. Share a theme with others in a group.

## What exists today

- A theme is a `ThemeDefinition` (`libs/api/src/theme.ts`): an id, a name, a vocabulary number, and one DTCG token tree for each color scheme. The vocabulary has 20 color roles.
- `LibraryTheme` is `{ source, definition }` (`theme/theme-library.ts`). The source is a curation URL or `moss:builtin`. `themeKey` is `<source>#<id>`. `parseThemeDefinition` checks shape and size (`MAX_THEME_BYTES`, 64 kB).
- My Themes, the user's choice and the switch for group themes live in `localStorage` (`theme/theme-choice.ts`). `applyMossTheme` writes a theme on an element. `followThemeChoices` calls back after each change.
- Moss derives nine more roles from the 20 (`theme/moss-roles.ts`). A theme can also set them by name.
- The group theme is a `GroupMetaData` entry named `theme`. `group-container.ts` draws it on the group area with `applyMossTheme`, and calls `broadcastThemeHints` so that Tools follow.
- The Library has a Themes section (`theme/elements/library-themes.ts`). It can add a theme to My Themes and remove it. It cannot create or change a theme.
- A contrast check exists only in tests (`theme-library.test.ts`, and `contrastRatio` in the theme audit script).

## Research: token formats in other tools

Searches were made on 2026-12-13. The list of sources is at the end of this section. Some claims come only from third-party pages. Those are marked "not checked at the source".

### The W3C Design Tokens format (DTCG)

- Status: version 2025.10 was published on 28 October 2025. It is a Final Community Group Report, and the group calls it the first stable version. It is not a W3C Standard.
- Modules: Format, Color and Resolver.
- Media type: the specification prefers `application/design-tokens+json` and also permits `application/json`. A tool that opens token files must accept both.
- File extensions: the specification recommends `.tokens` and `.tokens.json`. It asks a tool that saves a token file to use one of them.
- Colors: a color value is an object with `colorSpace` and `components`, and optional `alpha` and `hex`. Drafts before 2025.10 used a hex string. Many files and tools still use the string form.
- Resolver module: a `.resolver.json` file names sets and modifiers such as light and dark. Few tools read it yet.

The theme files of Moss already hold 2025.10 color objects. One scheme of a theme (`schemes.light`) is a valid DTCG token tree. The theme wrapper around it (`id`, `name`, `vocabulary`, `schemes`) is a Moss shape and not a DTCG file.

### Tools

| Tool                            | Reads DTCG           | Writes DTCG               | Notes                                                                                                                                                                                                                                                    |
| ------------------------------- | -------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Figma variables                 | Yes, built in        | Yes, built in             | One JSON file for each mode. Import accepts sRGB and HSL colors only. It turns `color.surface` into `color/surface`. Import into an existing mode updates values and adds no variables. The shape of colors in the export was not checked at the source. |
| Tokens Studio for Figma         | Yes, with a setting  | Yes, with a setting       | The default is its own older format (`value`, `type`). The DTCG setting writes `$value` and `$type`. Colors seem to stay hex strings (not checked at the source).                                                                                        |
| Style Dictionary                | Yes                  | Not its purpose           | Version 4 reads the draft form. Version 5.3 reads 2025.10 color objects. Its documentation says that 2025.10 support is not complete.                                                                                                                    |
| Terrazzo                        | Yes                  | Not its purpose           | Built on DTCG. Resolver support arrives with version 2 (release state not checked at the source).                                                                                                                                                        |
| Penpot                          | Yes                  | Partly                    | The default export is the Tokens Studio shape with several sets. A pull request from November 2026 adds 2025.10 import and a strict 2025.10 export profile. Its release state was not checked at the source.                                             |
| zeroheight, Supernova, Knapsack | Yes                  | Varies                    | Documentation platforms. They read token files to display them.                                                                                                                                                                                          |
| Sketch, Framer                  | Listed as supporters | Not checked at the source | Named in the announcement of the group. No details found.                                                                                                                                                                                                |

### Recommendation

Moss exports two formats and imports three.

Export:

- Moss theme file, `<name>.moss-theme.json`. It holds the whole `ThemeDefinition`, both schemes included. It is lossless. It is the form for other Moss users and for a curation file.
- Design tokens file, `<name>.<scheme>.tokens.json`, one file for each scheme, in DTCG 2025.10. The content is `schemes[scheme]` with `$type: "color"` on the `color` group. Each color keeps its `hex` field, so that a tool that knows only hex can still read it. The id, name and vocabulary of the theme go in a root `$extensions` entry with the key `social.theweave.theme`. One file for each scheme matches the import of Figma (one file for each mode), and Style Dictionary 5.3 and Terrazzo read the same file.

Import:

- A Moss theme file.
- A DTCG 2025.10 file with color objects.
- A DTCG draft file with hex strings as `$value`. This covers Tokens Studio in its DTCG setting and files made for Style Dictionary 4.

Moss does not write a Resolver file, the older Tokens Studio format (`value` and `type` with no `$`), or CSS. No tool in the table needs them to exchange colors with Moss.

One limit must be clear to the user. Other tools name tokens freely. Moss reads only tokens that have the name of a Moss role, such as `color.surface`. The practical work flow is: export from Moss, change the values in the other tool, and import the file again. A screen that maps foreign names to roles is not part of this plan.

### Sources

- Format module: https://www.designtokens.org/TR/2025.10/format/
- Color module: https://www.designtokens.org/tr/2025.10/color/
- Resolver module: https://www.designtokens.org/tr/2025.10/resolver/
- Announcement of the stable version: https://www.w3.org/community/design-tokens/2025/10/28/design-tokens-specification-reaches-first-stable-version/ and https://lists.w3.org/Archives/Public/public-design-tokens/2025Oct/0003.html
- Figma, "Modes for variables": https://help.figma.com/hc/en-us/articles/15343816063383-Modes-for-variables
- Tokens Studio, token format setting: https://docs.tokens.studio/manage-settings/token-format
- Style Dictionary and DTCG: https://styledictionary.com/info/dtcg/ and https://github.com/style-dictionary/style-dictionary/blob/main/CHANGELOG.md
- Terrazzo: https://terrazzo.app/docs/ and https://terrazzo.app/docs/guides/resolvers/
- Penpot: https://help.penpot.app/user-guide/design-systems/design-tokens/ , https://community.penpot.app/t/token-export-is-tokens-studio-format-not-dtcg-2025-10/10544 and https://github.com/penpot/penpot/pull/12481
- zeroheight on DTCG: https://zeroheight.com/learn/the-design-tokens-spec-dtcg-explained/

## Design

### Requirement 1: clone a theme

A user-made theme is a `LibraryTheme` with the source `moss:mine`. It lives in My Themes (`moss-my-themes`), like every other theme of the user. No new storage key is needed.

Rules:

- Every theme card in the Library gets a Clone button. This includes the Moss default and a user-made theme.
- The clone gets a new id: a slug of the name, a hyphen, and eight random hex digits. The id never changes after that. The random part keeps two people who clone the same theme from making the same key.
- The clone gets the name "Copy of <name>", cut to 80 characters. The user can change the name in the editor. Names need not be unique.
- The clone keeps `vocabulary`, both schemes and every token of the original. A clone of the Moss default therefore has all 29 roles set by name.
- Only a theme with the source `moss:mine` can be edited. To change any other theme, the user clones it first.
- The Library gets a My Themes area above the themes on offer. It lists the themes of the user, with Edit, Clone, Export and Remove on a user-made theme. Remove asks first for a user-made theme, because My Themes holds the only copy.

Two places need a change because a user-made theme changes under the same key:

- When the selected key equals the stored key, `group-theme-settings.ts` returns early. It must also compare the content. A new helper `sameTheme(a, b)` compares key and definition.
- When the user saves a theme that is also the user's choice (`moss-theme`), the save writes both copies.

The group's copy does not follow a save. The editor compares the key of the group theme with the key of the edited theme. If they are equal, a steward sees an "Update group theme" button after a save.

A new module holds this: `src/renderer/src/theme/theme-authoring.ts`, with `USER_THEME_SOURCE`, `isUserTheme`, `newThemeId`, `cloneTheme`, `renameTheme`, `updateMyTheme` and `sameTheme`. The storage functions take a `Storage` argument, as `readMyThemes` does, so that unit tests need no browser.

### Requirement 2: the floating editor

#### The panel

`moss-dialog` wraps `sl-dialog`, which is always modal: it has an overlay and it holds the focus. A modal dialog hides the thing the user edits. The editor is therefore a floating panel and not a `moss-dialog`.

- A small reusable element, `moss-floating-panel` in `src/renderer/src/ui/`, gives the frame: fixed position, a header that drags it, a close button, `role="dialog"` and `aria-modal="false"`. It takes its surface, border and shadow from the same styles as `moss-dialog` (`styles/surfaces.ts`).
- `moss-theme-editor` in `src/renderer/src/theme/elements/` is the content. `main-dashboard` mounts one instance. A window event `moss-edit-theme` with the theme key opens it.
- The questions that the editor asks (unsaved changes, remove) use `moss-dialog`.
- Buttons use `moss-button` and `moss-button-secondary`. Icon-only buttons use `moss-button-icon` inside `sl-tooltip`, with `aria-label`.
- The panel draws itself in the Moss default theme. It calls `applyMossTheme(panel.style, defaultTheme(), scheme, () => false)`, the same call that pins a theme on a group area. A draft with white text on white then cannot make the editor unreadable.

#### Live preview

The editor keeps a draft in memory. A new module, `src/renderer/src/theme/theme-draft.ts`, holds it:

```ts
export type PreviewPlace = { type: 'window' } | { type: 'group'; groupDnaHash: DnaHashB64 };
export type ThemeDraft = { theme: LibraryTheme; place: PreviewPlace; scheme?: ColorScheme };
export function setThemeDraft(draft: ThemeDraft | undefined): void;
export function userThemeToDraw(storage: Pick<Storage, 'getItem'>): LibraryTheme | undefined;
export function groupThemeToDraw(
  groupDnaHash: DnaHashB64,
  stored: LibraryTheme | undefined,
): LibraryTheme | undefined;
```

`setThemeDraft` dispatches the same local event that `theme-choice.ts` uses, so every `followThemeChoices` subscriber draws again. Three call sites change from the stored theme to the theme to draw:

- `followUserTheme` in `theme-choice.ts` draws the Moss window.
- `drawGroupTheme` in `group-container.ts` draws a group area and its frame color.
- `currentUiHints` in `applets/ui-hints.ts` builds the hint for Tools.

No new drawing code is needed. A change in the editor sets the draft, and the existing paths draw it.

The editor has a "Preview in" control with two values:

| Value      | What shows the draft                                                          |
| ---------- | ----------------------------------------------------------------------------- |
| Moss       | The Moss window, every group with no theme of its own, and their Tools        |
| This group | The selected group's area, its frame color and its Tools, on this device only |

When the editor opens from the group settings, "This group" is the default. When no group is open, that value is off. A preview never writes to the group. Other members see nothing until a steward saves the group theme.

Tools follow through `broadcastThemeHints`. When the drawn theme changes, `group-container` already calls it. For a window preview, `followUserTheme` already has an `onChange` hook that `moss-app.ts` uses. A color drag fires many events in a second, so the editor sets the draft at most once in 100 ms.

Closing the editor clears the draft, and everything goes back to the stored themes. A crash or reload does the same, because the draft is only in memory.

#### Save and revert

- Save checks the draft with `parseThemeDefinition` and writes it with `updateMyTheme`.
- Revert sets the draft back to the theme as it was at the last save.
- Close with unsaved changes asks: save, discard or go back.
- The name and the description are fields at the top of the panel.

#### The 20 roles

The panel lists the 20 roles of the vocabulary in six groups: backgrounds, text, borders, buttons and accent, status, overlay and shadow. Each row has the role name, a one-line purpose (the comments in `THEME_COLOR_ROLES` become localized strings), a swatch and a hex field.

- The color control is `sl-color-picker` with `format="hex"` and `opacity`. Shoelace is already in Moss. No other part of the renderer has a color control today, so this row sets the pattern.
- A change writes the token with `colorTokenFromHex`. The editor writes sRGB only.
- A token that the user does not touch stays as it is, with its color space, `$description` and `$extensions`.
- A token in another color space (from an import) shows the color of its `hex` field. If it has none, the editor asks the browser for the sRGB color through a canvas.
- A token that is an alias, such as `{color.surface}`, shows the resolved color and the text "same as surface". A change replaces the alias with a color.

#### The nine Moss roles

A closed section, "More colors for Moss", lists the nine roles of `moss-roles.ts`. Each row is Automatic or Custom.

- Automatic means that the theme has no token for the role. The swatch shows the derived color from `mossRoleColors`, and it follows the 20 roles as they change.
- Custom means that the theme sets the role. "Back to automatic" removes the token.
- Tools never receive these roles. The section says so in one line.

#### Light and dark

- The panel has a tab for each scheme the theme has.
- A tab switch also switches the scheme of the preview, so that the user sees what the tab edits. The draft carries an optional `scheme`. While it is set, `currentColorScheme` gives that value. `color-scheme.ts` gets a small override for this, in memory only. The stored preference of the user does not change.
- "Add dark scheme" (or light) creates the missing scheme from the Moss default colors of that scheme. A copy of the other scheme gives dark text on a dark background.
- If the theme has two schemes, the panel offers "Remove scheme".

#### Contrast warning

A new module, `src/renderer/src/theme/contrast.ts`, holds `contrastRatio` and `themeContrastProblems(theme, scheme)`. The pairs and limits are the ones that `theme-library.test.ts` already applies to the built-in themes: `text` on `surface` and on `app-bg` (4.5), `text-muted` on `surface` (4.5), `text-subtle` on `surface` (3), `text-on-accent` on `button-bg` (4.5) and on `accent` (3). The test then imports the module.

- The editor marks each row of a failing pair with a warning icon and an `sl-tooltip` that names the pair and the ratio. A line at the bottom counts the problems.
- If a scheme has a problem, the theme card in the picker and in the Library shows the same icon. This is the "contrast warning in the picker" of `plans/themes.md`, step 12.
- A warning never blocks a save. A pair that cannot be computed, because a color has alpha or is not sRGB, gives no warning.

### Requirement 3: export and import

A new module, `src/renderer/src/theme/theme-file.ts`, holds pure functions with no DOM:

```ts
export function exportMossTheme(theme: LibraryTheme): ThemeFile;
export function exportTokens(theme: LibraryTheme, scheme: ColorScheme): ThemeFile;
export function importThemeFile(text: string, fileName: string): ImportResult;
export function importTokensInto(
  theme: LibraryTheme,
  scheme: ColorScheme,
  text: string,
): ImportResult;
```

`ThemeFile` is `{ name, mediaType, text }`. `ImportResult` is a discriminated union: a theme with the list of roles found and roles filled in, or an error code that the UI turns into a message.

Where the user finds it:

- Export is a menu on a theme in My Themes and in the editor: "Moss theme file", "Design tokens, light" and "Design tokens, dark".
- "Import theme" in the Library creates a new user-made theme. The id is new. The name comes from the file, else from the file name.
- "Import tokens" in the editor changes the scheme of the open tab. It goes into the draft, so the user sees the result before a save.

File access stays in the renderer: an `<input type="file">` reads, and a `Blob` download with the media type `application/design-tokens+json` writes. No new IPC handler is planned. The first UI step must check that the main window lets a download through. Otherwise, the step adds one handler next to the existing `showSaveDialog` calls in `src/main/index.ts`.

Import rules:

- A file over 1 MB is refused before parsing. A token file from another tool can be larger than a theme, because it holds tokens that Moss does not use.
- The JSON must parse to an object. Anything else is an error.
- A Moss theme file is recognized by its `schemes` field. It goes through `parseThemeDefinition`.
- A token file is one scheme. Moss takes the scheme from the `social.theweave.theme` extension, else from `.light.` or `.dark.` in the file name, else it asks the user.
- Moss reads the tokens in the `color` group. If there is no such group, it reads the tokens at the root. It keeps those whose name is one of the 29 Moss roles.
- A value is a 2025.10 color object, a hex string (3, 4, 6 or 8 digits), or an alias. An alias to a token outside the roles is followed through the file to a color, with a check for cycles. Every color must pass `dtcgColorToCss`, so no text from the file reaches CSS.
- A new theme takes roles that the file lacks from the Moss default. An import into an open theme leaves those roles as they are.
- The UI reports the count, for example "14 of 20 roles found". A file with no role is an error.
- The result must pass `parseThemeDefinition`, which includes the 64 kB limit.

### Requirement 4: share with a group

#### What the group DNA offers today

Checked in `dnas/group` and `shared/group-client`:

- `GroupMetaData` entries. Validation lets the progenitor and stewards write them. In a group with no progenitor, validation lets every member write them (`validate_steward_permission`, the `None` branch). Entries cannot be updated or deleted. The latest entry for a name wins.
- `remote_signal_arbitrary` in the coordinator zome. Any member can send a `GroupRemoteSignal` to chosen members who are online. The renderer ignores a signal type it does not know (`group-store.ts`).
- The foyer DNA. A message is `{ created, text }`, sent as a signal.
- The `custom_views` zome. Any member can create a `CustomView` entry (`name`, `logo`, `html`, `js`, `css`).
- No entry type that a member who is not a steward can write and that is meant for group data.

#### Options

| Option                                                                                  | DNA change | Reaches                                       | Cost                                                                                                                                                                    |
| --------------------------------------------------------------------------------------- | ---------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. A member adds the group's theme to My Themes                                         | No         | The member                                    | Small. One button. The theme is already on the member's device.                                                                                                         |
| B. Send the exported file by any other means                                            | No         | Anyone                                        | None beyond requirement 3. The file can also go into a Tool that shares files.                                                                                          |
| C. Group theme shelf: a `GroupMetaData` entry named `theme-shelf` with a list of themes | No         | Every member, also offline and future members | Small. It copies `setGroupTheme` and `getGroupTheme`. Stewards write it. Each change writes the whole list, and old entries stay on the DHT, so the list needs a limit. |
| D. Offer by signal: a new `GroupRemoteSignal` type `theme-offer`                        | No         | Members who are online at that moment         | Medium. It needs a notice with Preview and Add, a list of received offers, and a limit against a member who sends many. Members on an older Moss do not see it.         |
| E. Post a theme in the foyer                                                            | No         | Members who are online, plus local history    | Medium. It needs a new message type and a card in the foyer. Older versions show raw text. It collides with the foyer history work in progress.                         |
| F. A theme entry that any member can write                                              | Yes        | Every member                                  | High. The integrity zome changes, so the DNA hash changes, and every group must move to a new group happ.                                                               |
| G. Store a theme in a `CustomView` entry                                                | No         | Every member                                  | Low in code, high in risk. It misuses an entry made for something else, older versions list it as a custom view, and the future of that zome is not decided.            |

#### Recommendation

Build A, B and C. Do not change the DNA.

- A covers "a member adds the group's theme to My Themes". The group settings show an "Add to My Themes" button next to the group theme, for every member. The theme keeps its source and id. If My Themes already has that key with other content, the added theme gets a new id.
- C is the sharing mechanism. The Library shows a section for each group of the user, "Themes of <group>", with the group theme and the shelf. A steward sees "Share with <group>" on each of My Themes. A member adds a shelf theme to My Themes with one click. The shelf holds at most 12 themes, and each passes `parseLibraryTheme` on read. In a group with no progenitor, every member can share this way.
- In a group with a progenitor, a member who is not a steward exports the file (B). The member gives it to a steward or to anyone else.
- If members who are not stewards need to offer a theme inside Moss, D is the next step. It is last in the step list and can be dropped.
- F and G are not recommended.

The stored shape follows the group theme: `{ schemaVersion: 1, savedAt, themes: LibraryTheme[] }`.

## Modules

| File                                                      | Purpose                                                                        |
| --------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `src/renderer/src/theme/theme-authoring.ts`               | Clone, rename, new ids, update a theme in My Themes, `sameTheme`               |
| `src/renderer/src/theme/theme-draft.ts`                   | The draft and which theme to draw in each place                                |
| `src/renderer/src/theme/theme-edit.ts`                    | Pure changes to a definition: set a role, clear a role, add or remove a scheme |
| `src/renderer/src/theme/contrast.ts`                      | Contrast ratio and the problems of a theme                                     |
| `src/renderer/src/theme/theme-file.ts`                    | Export and import                                                              |
| `src/renderer/src/ui/moss-floating-panel.ts`              | The non-modal panel frame                                                      |
| `src/renderer/src/theme/elements/theme-editor.ts`         | The editor: header, tabs, save and revert                                      |
| `src/renderer/src/theme/elements/theme-role-row.ts`       | One role: name, purpose, color control, warning                                |
| `src/renderer/src/theme/elements/library-my-themes.ts`    | The My Themes area of the Library                                              |
| `src/renderer/src/theme/elements/library-group-themes.ts` | The group sections of the Library                                              |
| `shared/group-client`                                     | `setGroupThemeShelf`, `getGroupThemeShelf`                                     |

Each element file stays under about 250 lines. `library-themes.ts` keeps the themes on offer and gets the Clone button only.

## Rules from the review

A review of this plan against the code found no wrong claim about the group DNA and no need for a redesign. It found the cases below. Each rule here overrides the design text above if the two differ.

### Preview

- A draft never reaches storage. `saveThemeColorCache` gets the stored choice from `readThemeChoice`, not the theme that `followUserTheme` draws. Without this rule a draft goes to `moss-theme-colors`, to the other windows and to the next start.
- The scheme override of the editor dispatches the color scheme event (`moss-color-scheme-change`) as well as the theme event. `followColorScheme` listens only to the first, and it sets `data-moss-color-scheme` and tells Tools the scheme.
- `groupThemeToDraw` is applied in the two places that tell Tools the theme: `broadcastThemeHints` and the applet configuration in `applet-host.ts`. `currentUiHints` has no group hash, so the callers do it.
- A broadcast to a Tool is skipped if its hints did not change. Today a change of a group draft sends two broadcasts per draw, one from `moss-app.ts` and one from `group-container.ts`.
- "Preview in: Moss" while the open group has its own theme changes nothing that the user can see. The editor says so and offers "This group".
- "Preview in: This group" is disabled if the user turned group themes off.
- If the draft lacks the scheme that Moss draws in, the preview shows the next theme in line, as a saved theme does. The editor says so on the tab of that scheme.

### Ids, sources and keys

- A clone id is a slug of the name, cut at 55 characters, plus a short random suffix. An empty slug becomes `theme`. The id rule is `^\S{1,64}$`, and `parseMyThemes` drops a theme that breaks it without a message, so the authoring test covers a name of 80 characters and a name with no letters.
- `parseLibraryTheme` limits the length of `source` to 200 characters.
- A theme that comes from a group, as the group theme or from the shelf, never keeps a `moss:` source. Moss stores it with the source `group:<group hash>`. A member can therefore not claim `moss:builtin` or `moss:mine`.
- Only a `moss:mine` theme opens in the editor. A theme from a group, a curation file or Moss is cloned first.
- If a theme added to My Themes has the key of a stored theme and other content, it replaces the stored one. `parseMyThemes` keeps the first entry of a key today, which drops a theme that was edited and shared again.
- The group picker marks a theme as selected only if the group draws the same content, not only the same key.
- Removing a user-made theme that is the user's choice asks first. The choice keeps its own copy, as for other themes.
- `saveMyThemes` catches a storage quota error and tells the user that the theme was not saved.

### Colors and files

- `colorTokenFromHex` throws on a hex color of 3 or 4 digits. The import and the hex field of the editor expand such a value to 6 or 8 digits first, and treat any other failure as a bad value.
- A swatch in the editor shows the resolved CSS color from `dtcgColorToCss`, never a raw `hex` or `$value` string of a file.

### Shelf

- Before a write, the shelf is read again from the network (`local = false`), and the new theme goes onto that list. Each write replaces the whole list and the latest link wins, so two stewards who write at the same moment can still lose one theme. The UI reloads the shelf after the write and shows what is stored.
- The shelf read checks the size of the stored text before it parses it, at 12 times `MAX_THEME_BYTES`. `MAX_THEME_BYTES` counts UTF-16 units, so the entry can pass 1 MB in bytes. It stays under the entry limit of 4 MB.

## Steps

Each step is one PR. Each starts with failing unit tests (vitest, `yarn test:unit`), then the code. A capture point in `tests/e2e/screenshots/themeCaptures.ts` runs as an optional shot and cannot fail CI, so no step relies on a capture alone: each step names a unit test.

1. Authoring module. Tests: a clone has a new id inside the id rule for a long name and for a name with no letters, the source `moss:mine`, the name rule and all tokens. `updateMyTheme` replaces by key. If the keys match, it also rewrites the user's choice. `sameTheme` sees a change of content. An added theme with a stored key and other content replaces the stored one. A `source` over the limit is refused.
2. Clone in the Library, and the My Themes area with Clone and Remove. Tests: the card list of the component for a stored clone, and the question before the removal of the theme in use. Capture `library-my-themes-clone`: clone Dusk, and expect a card "Copy of Dusk".
3. Draft and preview. Tests with a fake storage and a fake style target: with a window draft, `userThemeToDraw` gives the draft. With a group draft, `groupThemeToDraw` gives it for that group only. Clearing the draft gives the stored themes back. The stored first-paint colors do not change while a draft is drawn. An unchanged hint is not broadcast. Then change the call sites. No UI.
4. Contrast module, and the warning icon on theme cards. Tests: known ratios, the pairs, a color that cannot be computed gives no warning. `theme-library.test.ts` imports the module. Capture `theme-picker-contrast-warning` with a test theme of low contrast.
5. Editing functions (`theme-edit.ts`), no UI. Tests: set a role writes an sRGB token and leaves other tokens untouched, an alias becomes a color, a hex value of 3 digits is expanded, a save refuses a bad theme.
6. The floating panel: drag, close, focus and keyboard, with no editor content. Test: the position stays inside the window. Measure the geometry of an `sl-color-picker` popup inside the panel before the editor is built on it.
7. The editor in the panel with the 20 roles, name, description, save, revert and "Preview in", with the three preview rules above. Tests: the editor state functions (dirty, revert, which preview targets are offered). Capture `theme-editor-open`: change `app-bg` and expect `--moss-color-app-bg` on `<html>`, then close and expect it gone.
8. Schemes in the editor: tabs, the scheme override, add and remove a scheme. Tests: an added scheme has the Moss default roles, the scheme override does not touch storage and dispatches both events. Capture `theme-editor-dark-tab`.
9. Moss roles and the group in the editor: the "More colors for Moss" section, contrast marks on rows, and "Update group theme". Tests: a cleared Moss role is derived again, the picker marks a theme by content. Capture `group-theme-preview`: with "This group", expect the color on the group area and not on `<html>`.
10. File functions (`theme-file.ts`). The tests use fixture files in `src/renderer/src/theme/fixtures/`. The good files are a Moss theme file, a 2025.10 token file, a hex-string token file, and a file with foreign tokens and aliases. The bad files are a file with a cycle, a file over the limit, and text that is not JSON. An export followed by an import gives the same colors.
11. Export and import in the UI. Test: an imported file becomes a `moss:mine` theme with a new id. Before the merge, one person takes an exported token file through Figma: import, change a value, export. That person imports the result into Moss and records the outcome in this plan. Capture `library-import-theme` with a fixture file.
12. A member adds the group theme to My Themes. Tests: the stored source is `group:<group hash>`, and the key rule on a collision. Capture `group-theme-add-to-my-themes`.
13. Group theme shelf, storage only: the group client functions and the store. Tests: parsing of the stored shape, the size check before the parse, the limit of 12, a bad entry costs only itself, a `moss:` source is replaced. If `setGroupTheme` has a test in the `tests` workspace, the shelf gets one beside it.
14. Group theme shelf, UI: the group sections in the Library and "Share with <group>", with the read before the write. Test: the list that the component shows after a write is the stored list. Capture `library-group-themes`.
15. Later, after the first version: offer by signal (option D).

### Localization

Every step with UI text marks its strings with `msg()`, and with `str` for a string that holds a name. The step then runs `npx lit-localize extract` in `src/renderer`. It fills the eight target files: `de`, `fr`, `es`, `tr`, `it`, `pt`, `ja` and `nl`. It then runs `npx lit-localize build` and `yarn typecheck:web`.

Role names in the editor stay the token names, such as `surface-raised`, because a designer sees the same names in the exported file. Only the purpose line of each role is translated. The estimate is about 60 strings: 29 purpose lines, and about 30 labels and messages of the editor, the Library and the import.

### Documentation

The user guide gets a page for the editor at the next release, with the captures of steps 2, 7, 8, 9 and 11. The theme file formats go into the Tool developer documentation at the same time, with the roles (`plans/themes.md`, step 9).

## Risks

- The exact JSON that Figma exports was not seen. Step 11 has the check. If Figma writes hex strings, the import already reads them.
- `sl-color-picker` opens a popup inside a fixed, dragged panel. If the popup is cut off or misplaced, measure the real geometry before a fix (project rule 7).
- A draft is drawn through inline custom properties on each change. The limit of one draw in 100 ms keeps that cheap. If Tools lag, raise the limit for the broadcast only.
- Parts of Moss that do not use role tokens do not follow the draft. This is the limit that `plans/themes.md` already names.

## Decisions

The user accepted each recommended answer on 2026-12-13.

1. The editor is a floating panel that is not a `moss-dialog`. `sl-dialog` cannot be non-modal, and the panel reuses the dialog surface styles.
2. A Save button with Revert. The preview is immediate, and a button keeps a half-made theme out of a group picker.
3. No export of hex-string token files in the first version. The 2025.10 file carries a `hex` field, and the import reads hex strings.
4. The steward-written shelf is enough for sharing for now. The offer by signal comes later.
5. Any member of a group with no progenitor can write to the shelf. It is the rule that the DNA already applies to the group theme.
6. A contrast problem does not block "set as group theme". Moss shows the warning and asks the steward before the save.
7. The editor opens from an Edit button on each user-made card, in the My Themes area of the Library and in both theme pickers.
8. A new scheme starts from the Moss default.
9. The shelf holds 12 themes at most.

## Build status

On 2026-12-13, steps 1 to 14 are built. Each has unit tests, and the tour checks each in the running app.

Differences from the design text:

- The Edit button is on the cards of the My Themes area of the Library only. The two theme pickers sit in modal dialogs, and the editor panel is not usable while such a dialog is open.
- The editor has no hex text field for a role. The color picker has one.
- The role row is part of `theme-editor.ts`. The styles of the editor are in `theme-editor-styles.ts`, and the Export menu and Import button are in `theme-files.ts`.
- `importThemeFile` takes the scheme as a third argument. For a token file that does not name its scheme, it gives the error `no-scheme`, the Library asks the user, and it imports again.
- An alias from one role to another role stays an alias after an import. An alias to any other token becomes the color that it points to.
- A theme from a group that has the key of a stored theme replaces the stored one. It does not get a new id.
- "Add to My Themes" shows only while My Themes lacks the content of the group theme.
- The Library has one list, "Available themes". Decision of 2026-12-13: the theme is canonical, so the Library shows each theme once. Copies with the same id and the same colors in My Themes, in a curation file and in groups are one card (`theme-catalog.ts`, `themeIdentity`). A reworded name or description does not make another theme. The card names the groups that use the theme: "Group theme of <group>", "Shared by <nickname> in <group>".
- A theme that the user has carries the badge "In My Themes" and sorts first.
- A card has one main button, Add or Remove, and a "More" menu (`theme-menu.ts`) with Edit, Clone, the export formats and "Share with a group". The share items are checkboxes, one for each group whose shelf the user can change.
- Each shelf entry stores the agent key of the member who shared it (`sharedBy`). The writer states it, so it is a claim of a member who can write group data.
- The stewards set the default theme of a group. Each member can select another theme for the group under "My theme for this group". That choice stays on the member's device (`group-theme-choice.ts`, storage key `moss-group-theme-choices`), goes before the default, and holds also while the member has group themes turned off. The Appearance tab of the group settings has one picker for this. Its first card follows the default, a badge marks the theme that is the default, and a steward makes their own choice the default with a button.
- Later: sort or filter the Library by the groups that use a theme.
- A theme on the shelf with a `moss:` or `group:` source gets the source `group:<group hash>`. A theme of a curation file keeps its source.
- The group client gives the stored text of the shelf. The renderer checks the size, parses it and checks each theme (`theme-shelf.ts`).

Not checked yet:

- The native save dialog of an export. The tour reads the file from the download link, because it cannot answer a native dialog. One person must export a file in a build.
- The Figma round trip of step 11.
- The shelf as a second member sees it. The tour checks the write, the read from the network and the removal as the steward.
