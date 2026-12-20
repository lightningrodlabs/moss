import { describe, expect, it } from 'vitest';
import { groupsShownInCrossGroupView } from './shown-groups.js';

const appletsByGroup: Array<[string, string[]]> = [
  ['groupA', ['tempoA', 'otherA']],
  ['groupB', ['tempoB']],
  ['groupC', ['tempoShared']],
  ['groupD', ['tempoShared', 'otherD']],
  ['groupE', ['otherE']],
];
const toolApplets = ['tempoA', 'tempoB', 'tempoShared'];

describe('groupsShownInCrossGroupView', () => {
  it('marks every group that has an instance of the tool when the view reports nothing', () => {
    expect(groupsShownInCrossGroupView(toolApplets, undefined, appletsByGroup)).toEqual([
      'groupA',
      'groupB',
      'groupC',
      'groupD',
    ]);
  });

  it('marks only the groups of the instances that the view shows', () => {
    expect(groupsShownInCrossGroupView(toolApplets, ['tempoB'], appletsByGroup)).toEqual([
      'groupB',
    ]);
  });

  it('marks every group that shares a shown instance', () => {
    expect(groupsShownInCrossGroupView(toolApplets, ['tempoShared'], appletsByGroup)).toEqual([
      'groupC',
      'groupD',
    ]);
  });

  it('ignores reported applets that are not instances of the tool', () => {
    expect(groupsShownInCrossGroupView(toolApplets, ['otherE'], appletsByGroup)).toEqual([]);
  });

  it('marks no group when the view shows no instance', () => {
    expect(groupsShownInCrossGroupView(toolApplets, [], appletsByGroup)).toEqual([]);
  });
});
