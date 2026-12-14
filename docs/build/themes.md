# Following the Moss Theme

Moss 0.16 has a light and a dark color scheme, and themes. A theme is a named set of colors. Moss tells each Tool which scheme and which theme apply to it, so that the Tool can use the same colors. A Tool that ignores them works as before.

To offer a theme of your own to Moss users, see [Publishing a Theme](./publishing-a-theme).

## Use the theme in CSS

Moss sets the colors as CSS custom properties on the root element (`<html>`) of your Tool. Each color has a role, which says what the color is for. The property for a role is `--weave-color-<role>`:

```css
body {
  background: var(--weave-color-app-bg, white);
  color: var(--weave-color-text, black);
}

.card {
  background: var(--weave-color-surface, white);
  border: 1px solid var(--weave-color-border, #dddddd);
}
```

Moss updates the properties when the theme changes, so this needs no script. CSS custom properties also reach elements inside a shadow root.

Give each `var()` a fallback color. A theme can omit a role, and the properties do not exist in Moss 0.15 or outside Moss.

If your Tool already has its own CSS variables, change only their definitions:

```css
:root {
  --my-panel-color: var(--weave-color-surface, #ffffff);
  --my-text-color: var(--weave-color-text, #151a11);
}
```

## Color roles

Moss sends these 20 roles. A later version can add roles, but it does not rename or remove one.

| Role              | Use                                              |
| ----------------- | ------------------------------------------------ |
| `app-bg`          | Window background                                |
| `surface`         | Cards, dialogs and inputs                        |
| `surface-raised`  | Menus, tooltips and popovers                     |
| `surface-sunken`  | Fields and wells                                 |
| `surface-hover`   | A row or item under the pointer                  |
| `text`            | Main text                                        |
| `text-muted`      | Secondary text                                   |
| `text-subtle`     | Placeholders and hints                           |
| `text-on-accent`  | Text on `accent` and on `button-bg`              |
| `border`          | Default border                                   |
| `border-strong`   | Border of an input under the pointer or in focus |
| `button-bg`       | Primary button                                   |
| `button-bg-hover` | Primary button under the pointer                 |
| `accent`          | Selection, focus ring and links                  |
| `accent-subtle`   | Background with a tint of the accent color       |
| `success`         | Success                                          |
| `warning`         | Warning                                          |
| `danger`          | Errors and destructive actions                   |
| `overlay`         | Backdrop behind a dialog                         |
| `shadow`          | Box shadows                                      |

Select a role by its use, not by its color in the default theme. For example, `button-bg` is black in the light default theme, but another theme can make it blue.

Set the background and the text of an element together. If you set only one of them, the other keeps a fixed color, and the text can become unreadable in another theme.

If you need a shade that has no role, mix it from a role:

```css
.selected {
  background: color-mix(in srgb, var(--weave-color-accent, #7461eb) 20%, transparent);
}
```

## Light and dark

The attribute `data-weave-color-scheme` on the root element is `light` or `dark`. Use it for what a color role cannot express, such as the native controls of the browser or a second version of an image:

```css
:root[data-weave-color-scheme='dark'] {
  color-scheme: dark;
}
```

Do not use the media query `prefers-color-scheme` for this. Until the user selects a color scheme in Moss, the media query gives the scheme of the operating system. That can be dark while Moss is light.

Some component libraries need a class on the root element for their dark theme. This example sets the class of Shoelace:

```ts
import '@shoelace-style/shoelace/dist/themes/light.css';
import '@shoelace-style/shoelace/dist/themes/dark.css';

const root = document.documentElement;
const followScheme = () =>
  root.classList.toggle('sl-theme-dark', root.getAttribute('data-weave-color-scheme') === 'dark');
followScheme();
new MutationObserver(followScheme).observe(root, {
  attributeFilter: ['data-weave-color-scheme'],
});
```

## Read the theme in script

If your Tool draws colors without CSS, for example on a canvas, read them from the UI hints. UI hints are what Moss tells a Tool about the look and the language of its UI.

```ts
import { WeaveClient, type UiHints } from '@theweave/api';

const weaveClient = await WeaveClient.connect(appletServices);

function draw(hints: UiHints) {
  const background = hints.theme?.colors.surface ?? '#ffffff';
  const text = hints.theme?.colors.text ?? '#151a11';
  drawBoard(background, text);
}

draw(weaveClient.getUiHints());

const unsubscribe = weaveClient.onUiHintsChange((hints, changed) => {
  if (changed.includes('theme')) draw(hints);
});
```

`onUiHintsChange` calls your function with all hints and the names of the hints that changed. The hints are:

| Field         | Content                                                                       |
| ------------- | ----------------------------------------------------------------------------- |
| `locale`      | The language of the Moss UI, for example `en` or `de`. It is always present.  |
| `colorScheme` | `'light'` or `'dark'`                                                         |
| `theme`       | The theme, with its `id`, its `scheme` and its `colors` as CSS colors by role |

An older host sends only `locale`. `getUiHints` and `onUiHintsChange` work there too, with `colorScheme` and `theme` absent. They replace `getLocale` and `onLocaleChange`, which are deprecated.

Do not test `theme.id` to select colors. Users make their own themes, so your Tool receives themes that you do not know.

## Which theme a Tool receives

Moss uses the first theme in this list that has colors for the current color scheme:

1. The theme that the user selected for the group of the Tool.
2. The default theme of the group, which a steward sets. The user can switch group themes off.
3. The theme that the user selected for Moss.
4. The Moss default theme.

A cross-group view belongs to no single group, so its list starts at step 3. Two instances of your Tool can have different themes at the same time. Do not store the theme in storage that the instances share.

## Elements from `@theweave/elements`

The elements `wal-embed`, `wal-to-pocket`, `select-asset-menu` and `share-wal` use the theme from version 0.7 on. They need no code in your Tool.

## Test your Tool

1. Run your Tool with the `weave` CLI, as described in [Configure CLI](./configure-cli).
2. In Moss, open Settings > Appearance and select the Dark color scheme.
3. Make sure that all text, icons and borders of your Tool are readable.
4. Open the Library, select Themes, and select Clone in the More menu of a theme.
5. Select Edit in the More menu of the copy.
6. If the group of your Tool has its own theme, open the group and select This group under "Preview in".
7. Give the roles colors that are easy to recognize.

Your Tool shows each change while you edit. An element that keeps its color does not use a role.

The [example Tool](https://github.com/lightningrodlabs/moss/tree/main/example/ui) follows the theme and lists the colors that it receives.
