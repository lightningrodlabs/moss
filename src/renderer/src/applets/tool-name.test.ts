import { describe, expect, it } from 'vitest';

import { isToolNameTaken, toolDisplayName, toolNameFromStatus, withToolName } from './tool-name';

describe('toolDisplayName', () => {
  const applet = { custom_name: 'Board' };

  it('uses the name from the install entry when the group set none', () => {
    expect(toolDisplayName(applet, undefined)).toBe('Board');
    expect(toolDisplayName(applet, { tags: [] })).toBe('Board');
  });

  it('uses the group name when set', () => {
    expect(toolDisplayName(applet, { tags: [], name: 'Planning' })).toBe('Planning');
  });

  it('ignores a blank group name', () => {
    expect(toolDisplayName(applet, { tags: [], name: '   ' })).toBe('Board');
  });

  it('trims the group name', () => {
    expect(toolDisplayName(applet, { tags: [], name: ' Planning ' })).toBe('Planning');
  });
});

describe('isToolNameTaken', () => {
  const taken = ['Board', 'Chat Room'];

  it('matches names regardless of case and surrounding space', () => {
    expect(isToolNameTaken('board', taken)).toBe(true);
    expect(isToolNameTaken('  Chat room ', taken)).toBe(true);
  });

  it('accepts a new name', () => {
    expect(isToolNameTaken('Notes', taken)).toBe(false);
  });

  it('lets a tool keep its own current name', () => {
    expect(isToolNameTaken('board', taken, 'Board')).toBe(false);
    expect(isToolNameTaken('Chat Room', taken, 'Board')).toBe(true);
  });
});

describe('withToolName', () => {
  it('sets the name and keeps the tags', () => {
    expect(withToolName({ tags: ['always-online'] }, ' Planning ')).toEqual({
      tags: ['always-online'],
      name: 'Planning',
    });
  });

  it('creates metadata when there is none', () => {
    expect(withToolName(undefined, 'Planning')).toEqual({ tags: [], name: 'Planning' });
  });

  it('drops the name when it is blank', () => {
    expect(withToolName({ tags: ['x'], name: 'Old' }, '  ')).toEqual({ tags: ['x'] });
  });
});

describe('toolNameFromStatus', () => {
  const applet = { custom_name: 'Board' };

  it('uses the install name while the metadata loads', () => {
    expect(toolNameFromStatus({ status: 'pending' }, 'id', applet)).toBe('Board');
  });

  it('uses the group name of that Tool once loaded', () => {
    const value = { id: { tags: [], name: 'Planning' }, other: { tags: [], name: 'X' } };
    expect(toolNameFromStatus({ status: 'complete', value }, 'id', applet)).toBe('Planning');
  });
});
