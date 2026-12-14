# Publishing a Theme

A theme is a named set of colors for Moss and its Tools. You publish a theme in a [curation list](./publishing-a-tool#the-curation-list), the same file that recommends Tools. Moss shows the themes of all curation lists of a user in the Themes section of the Library.

You do not need to publish a theme to share it with a group. A steward of a group can share a theme with the group from the menu of the theme in the Library.

This page is about making a theme. To use the theme of the user in your Tool, see [Following the Moss Theme](./themes).

## Make a theme in Moss

1. In Moss, open the Library and select Themes.
2. On the card of a theme, open the More menu and select Clone.
3. In the More menu of the copy, select Edit.
4. Change the colors and the name, then save.
5. In the More menu of your theme, under Export, select "Moss theme file".

Moss saves a file with the ending `.moss-theme.json`. It holds the theme in the form that a curation list needs.

You can also edit the colors in a design application. Moss exports and imports files in the [W3C Design Tokens format](https://www.designtokens.org/), one file for each color scheme. Moss reads only the tokens that have the name of a role, such as `color.surface`.

## The theme format

The type `ThemeDefinition` in `@theweave/api` defines the format. You can also write a theme in TypeScript, with `colorTokenFromHex` for the colors:

```typescript
import { colorTokenFromHex, type ThemeDefinition } from '@theweave/api';

export const harbor: ThemeDefinition = {
  id: 'harbor', // MUST NOT change once published
  name: 'Harbor',
  description: 'Gray and blue.',
  vocabulary: 1,
  schemes: {
    light: {
      color: {
        'app-bg': colorTokenFromHex('#e3e9ee'),
        surface: colorTokenFromHex('#ffffff'),
        'surface-raised': { $value: '{color.surface}' },
        text: colorTokenFromHex('#14202b'),
        // ...the other roles
      },
    },
  },
};
```

- `id` has 1 to 64 characters and no whitespace. The export gives your theme an id with a random ending. You can replace it before you publish the theme for the first time.
- `name` has 80 characters at most.
- `vocabulary` is the version of the list of roles. The current version is 1.
- `schemes` has `light`, `dark` or both. If a theme has only one scheme, it does not apply in the other one. Moss then uses the next theme that has the scheme, such as its default theme.

Each color is a token of the Design Tokens format, or a reference to another role of the same scheme, such as `{color.surface}`. `colorTokenFromHex` accepts hex colors with 6 or 8 digits. The last two of 8 digits set the opacity.

Moss ignores a theme that is larger than 64 kB or that breaks one of these rules.

## Define the roles

Define all 20 roles in each scheme of your theme. [Color roles](./themes#color-roles) lists them.

Moss has nine more roles for its own window. Tools do not receive them. If your theme does not define one, Moss uses the color in this table:

| Role                 | Color that Moss uses           |
| -------------------- | ------------------------------ |
| `surface-muted`      | `surface-sunken`               |
| `border-subtle`      | `border`                       |
| `control-hover`      | `surface-hover`                |
| `focus-ring`         | `accent-subtle`                |
| `button-bg-disabled` | `text-subtle`                  |
| `panel`              | `app-bg` mixed with 15% `text` |
| `gradient-top`       | `app-bg`                       |
| `gradient-bottom`    | `surface-sunken`               |
| `nav-selected`       | `surface-raised`               |

A copy of the Moss default theme defines all nine. If you start from that copy, change them too, or select "Back to automatic" for each one in the editor.

## Make sure that text is readable

Moss shows a warning on a theme if one of these pairs has less than the minimum contrast ratio:

| Text             | Background  | Minimum |
| ---------------- | ----------- | ------- |
| `text`           | `surface`   | 4.5     |
| `text`           | `app-bg`    | 4.5     |
| `text-muted`     | `surface`   | 4.5     |
| `text-subtle`    | `surface`   | 3       |
| `text-on-accent` | `button-bg` | 4.5     |
| `text-on-accent` | `accent`    | 3       |

Moss skips a pair if one of its colors is transparent or is not an sRGB color. Make sure that such a pair is readable yourself.

## Add the theme to a curation list

Add your theme to the optional field `themes` of the curation list:

```typescript
import { defineCurationLists } from '@theweave/moss-types';
import { harbor } from './harbor.js';

export default defineCurationLists({
  curator: {
    // ...
  },
  curationLists: {
    // ...
  },
  themes: [harbor],
});
```

Generate the JSON file and publish it at a stable URL, as described in [Publishing a Tool](./publishing-a-tool#the-curation-list). A Moss version without themes ignores the field.

The Lightningrod Labs curation list has an example in [`0.16/modify/themes-0.16.ts`](https://github.com/lightningrodlabs/weave-tool-curation/blob/main/0.16/modify/themes-0.16.ts).

## Change a published theme

Do not change the `id` of a published theme. Moss identifies a theme by the URL of its curation list and its `id`.

When a user adds a theme, Moss stores a complete copy of it. A group also stores a copy. Therefore a change of your theme does not reach the people who already use it. To get the new colors, a user removes the theme from My Themes and adds it again.
