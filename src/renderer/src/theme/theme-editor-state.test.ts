import { describe, expect, it } from 'vitest';
import { cloneTheme, renameTheme } from './theme-authoring';
import {
  editedScheme,
  isDirty,
  placeAfterNavigation,
  previewPlaces,
  startEditing,
} from './theme-editor-state';
import { setRoleColor } from './theme-edit';
import { defaultTheme } from './theme-library';

const mine = () => cloneTheme(defaultTheme(), 'Mine', () => 'mine');

describe('startEditing', () => {
  it('starts clean, in the Moss window', () => {
    const state = startEditing(mine());
    expect(isDirty(state)).toBe(false);
    expect(state.place).toEqual({ type: 'window' });
  });

  it('is dirty after a change and clean after the change is undone', () => {
    const state = startEditing(mine());
    const changed = { ...state, draft: setRoleColor(state.draft, 'light', 'text', '#123456')! };
    expect(isDirty(changed)).toBe(true);
    expect(isDirty({ ...changed, draft: changed.saved })).toBe(false);
    expect(isDirty({ ...state, draft: renameTheme(state.draft, 'Other') })).toBe(true);
  });
});

describe('editedScheme', () => {
  it('is the scheme that Moss draws in, if the theme has it', () => {
    expect(editedScheme(mine(), 'dark')).toBe('dark');
    expect(editedScheme(mine(), 'light')).toBe('light');
  });

  it('is the scheme that the theme has, if it lacks the one that Moss draws in', () => {
    const lightOnly = mine();
    delete lightOnly.definition.schemes.dark;
    expect(editedScheme(lightOnly, 'dark')).toBe('light');
  });
});

describe('previewPlaces', () => {
  it('offers only the Moss window with no group open', () => {
    expect(previewPlaces({ openGroup: undefined, useGroupThemes: true })).toEqual({
      group: undefined,
      windowHidden: false,
    });
  });

  it('offers the open group', () => {
    const places = previewPlaces({
      openGroup: 'g1',
      useGroupThemes: true,
      openGroupHasTheme: false,
    });
    expect(places.group).toEqual({ type: 'group', groupDnaHash: 'g1' });
    expect(places.windowHidden).toBe(false);
  });

  it('says that a window preview does not show while the open group has its own theme', () => {
    const places = previewPlaces({
      openGroup: 'g1',
      useGroupThemes: true,
      openGroupHasTheme: true,
    });
    expect(places.windowHidden).toBe(true);
  });

  it('does not offer the group if the user turned group themes off', () => {
    const places = previewPlaces({
      openGroup: 'g1',
      useGroupThemes: false,
      openGroupHasTheme: true,
    });
    expect(places.group).toBeUndefined();
    expect(places.windowHidden).toBe(false);
  });
});

describe('placeAfterNavigation', () => {
  it('keeps a window preview', () => {
    expect(placeAfterNavigation({ type: 'window' }, 'g2', true)).toEqual({ type: 'window' });
  });

  it('moves a group preview to the group that is now open', () => {
    expect(placeAfterNavigation({ type: 'group', groupDnaHash: 'g1' }, 'g2', true)).toEqual({
      type: 'group',
      groupDnaHash: 'g2',
    });
  });

  it('falls back to the window with no group open or with group themes off', () => {
    const inGroup = { type: 'group', groupDnaHash: 'g1' } as const;
    expect(placeAfterNavigation(inGroup, undefined, true)).toEqual({ type: 'window' });
    expect(placeAfterNavigation(inGroup, 'g1', false)).toEqual({ type: 'window' });
  });
});

describe('the roles that the editor lists', () => {
  it('are the roles of the vocabulary, each once', async () => {
    const { THEME_COLOR_ROLES } = await import('@theweave/api');
    const { ROLE_GROUPS } = await import('./elements/theme-roles');
    const listed = ROLE_GROUPS.flatMap((group) => group.roles);
    expect([...listed].sort()).toEqual([...THEME_COLOR_ROLES].sort());
  });
});
