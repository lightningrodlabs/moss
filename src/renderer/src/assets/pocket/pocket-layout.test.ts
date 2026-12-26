import { describe, expect, it } from 'vitest';
import { nextOpenDialog, pocketLayout } from './pocket-layout.js';

describe('pocketLayout', () => {
  it('shows only the search field in the search dialog', () => {
    expect(pocketLayout('search')).toEqual({
      action: 'open',
      title: false,
      search: true,
      hitsToPocket: true,
      createNew: false,
      recentlyCreated: false,
      pocketContent: false,
      shortcut: 'Alt + S',
    });
  });

  it('shows only saved and recently created assets in the Pocket dialog', () => {
    expect(pocketLayout('pocket')).toEqual({
      action: 'open',
      title: false,
      search: false,
      hitsToPocket: false,
      createNew: false,
      recentlyCreated: true,
      pocketContent: true,
      shortcut: 'Alt + P',
    });
  });

  it('shows every source in the select picker', () => {
    expect(pocketLayout('select')).toEqual({
      action: 'select',
      title: true,
      search: true,
      hitsToPocket: false,
      createNew: true,
      recentlyCreated: true,
      pocketContent: true,
      shortcut: undefined,
    });
  });

  it('leaves out Create New in the select picker without creation', () => {
    expect(pocketLayout('select-no-create')).toEqual({
      ...pocketLayout('select'),
      createNew: false,
    });
  });
});

describe('nextOpenDialog', () => {
  it('opens the requested dialog when none is open', () => {
    expect(nextOpenDialog(undefined, 'search')).toBe('search');
    expect(nextOpenDialog(undefined, 'pocket')).toBe('pocket');
  });

  it('closes the dialog when the same one is requested again', () => {
    expect(nextOpenDialog('search', 'search')).toBeUndefined();
    expect(nextOpenDialog('pocket', 'pocket')).toBeUndefined();
  });

  it('switches from one dialog to the other', () => {
    expect(nextOpenDialog('search', 'pocket')).toBe('pocket');
    expect(nextOpenDialog('pocket', 'search')).toBe('search');
  });

  it('leaves a select picker open', () => {
    expect(nextOpenDialog('select', 'search')).toBe('select');
    expect(nextOpenDialog('select-no-create', 'pocket')).toBe('select-no-create');
  });
});
