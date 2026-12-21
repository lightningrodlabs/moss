import { describe, expect, it } from 'vitest';
import { originAnimations } from './dialog-origin-animation';

const viewport = { left: 0, top: 0, width: 1000, height: 800 };

describe('originAnimations', () => {
  it('grows the dialog out of the center of the origin', () => {
    const origin = { left: 900, top: 20, width: 40, height: 40 };
    const { show } = originAnimations(origin, viewport);
    expect(show.keyframes[0]).toMatchObject({ opacity: 0, translate: '420px -360px' });
    expect(show.keyframes[1]).toMatchObject({ opacity: 1, scale: 1, translate: '0px 0px' });
  });

  it('shrinks the dialog back into the origin when it closes', () => {
    const origin = { left: 900, top: 20, width: 40, height: 40 };
    const { show, hide } = originAnimations(origin, viewport);
    expect(hide.keyframes).toEqual([...show.keyframes].reverse());
  });

  it('measures from the center of the target, which need not be the whole window', () => {
    const origin = { left: 900, top: 20, width: 40, height: 40 };
    const target = { left: 80, top: 8, width: 1000, height: 800 };
    const { show } = originAnimations(origin, target);
    expect(show.keyframes[0]).toMatchObject({ translate: '340px -368px' });
  });

  it('starts small, so that the dialog reads as coming from the button', () => {
    const { show } = originAnimations({ left: 0, top: 0, width: 10, height: 10 }, viewport);
    expect(show.keyframes[0].scale).toBeLessThan(0.5);
  });
});
