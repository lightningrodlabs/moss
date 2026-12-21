import { describe, expect, it } from 'vitest';
import { groupsByTool } from './installed-groups';

describe('groupsByTool', () => {
  it('lists the groups each tool is installed in', () => {
    expect(
      groupsByTool([
        { toolCompatibilityId: 'kando', groups: ['g1'] },
        { toolCompatibilityId: 'tempo', groups: ['g2'] },
        { toolCompatibilityId: 'kando', groups: ['g2'] },
      ]),
    ).toEqual({ kando: ['g1', 'g2'], tempo: ['g2'] });
  });

  it('counts a group once when a tool is installed in it twice', () => {
    expect(
      groupsByTool([
        { toolCompatibilityId: 'kando', groups: ['g1'] },
        { toolCompatibilityId: 'kando', groups: ['g1'] },
      ]),
    ).toEqual({ kando: ['g1'] });
  });

  it('leaves out an install that belongs to no group', () => {
    expect(groupsByTool([{ toolCompatibilityId: 'kando', groups: [] }])).toEqual({});
  });
});
