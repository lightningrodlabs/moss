import { describe, expect, it } from 'vitest';

import { clickIsOutside } from './outside-click.js';

describe('clickIsOutside', () => {
  const host = { id: 'host' };
  const panel = { id: 'panel' };
  const select = { id: 'select' };
  const trigger = { id: 'trigger' };
  const other = { id: 'other' };

  it('is false for a click on a control in the panel, although the event target is the shadow host', () => {
    expect(clickIsOutside([select, panel, host], [panel, trigger])).toBe(false);
  });

  it('is false for a click on the trigger', () => {
    expect(clickIsOutside([trigger, host], [panel, trigger])).toBe(false);
  });

  it('is true for a click elsewhere', () => {
    expect(clickIsOutside([other, host], [panel, trigger])).toBe(true);
  });

  it('ignores elements that are not rendered', () => {
    expect(clickIsOutside([other], [undefined, null])).toBe(true);
  });
});
