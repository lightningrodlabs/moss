/** A Shoelace element animation: keyframes plus Web Animations options. */
export type DialogAnimation = {
  keyframes: Array<{ opacity: number; scale: number; translate?: string }>;
  options: KeyframeAnimationOptions;
};

type Rect = { left: number; top: number; width: number; height: number };

const OPTIONS: KeyframeAnimationOptions = { duration: 250, easing: 'ease' };

/** Shoelace's own dialog animations: a fade with a slight zoom at the center. */
export const centeredAnimations: { show: DialogAnimation; hide: DialogAnimation } = {
  show: {
    keyframes: [
      { opacity: 0, scale: 0.8 },
      { opacity: 1, scale: 1 },
    ],
    options: OPTIONS,
  },
  hide: {
    keyframes: [
      { opacity: 1, scale: 1 },
      { opacity: 0, scale: 0.8 },
    ],
    options: OPTIONS,
  },
};

/**
 * Animations that grow a target (a centered dialog, or a page) out of the
 * element that opened it, and shrink it back into that element when it closes.
 * `target` is where the target sits when fully shown.
 */
export function originAnimations(
  origin: Rect,
  target: Rect,
): { show: DialogAnimation; hide: DialogAnimation } {
  const dx = Math.round(origin.left + origin.width / 2 - (target.left + target.width / 2));
  const dy = Math.round(origin.top + origin.height / 2 - (target.top + target.height / 2));
  const showKeyframes = [
    { opacity: 0, scale: 0.1, translate: `${dx}px ${dy}px` },
    { opacity: 1, scale: 1, translate: '0px 0px' },
  ];
  return {
    show: { keyframes: showKeyframes, options: OPTIONS },
    hide: { keyframes: [...showKeyframes].reverse(), options: OPTIONS },
  };
}

/**
 * Plays the show or hide animation of `element` relative to `origin`, the
 * rectangle of the element that opened it. The hide animation holds its last
 * frame, so the caller can hide the element before cancelling it.
 */
export function animateFromOrigin(
  element: Element,
  origin: Rect,
  direction: 'show' | 'hide',
): Animation {
  const animation = originAnimations(origin, element.getBoundingClientRect())[direction];
  // Reduced motion jumps straight to the last frame, as Shoelace's dialogs do.
  const reduceMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return element.animate(animation.keyframes, {
    ...animation.options,
    ...(reduceMotion ? { duration: 0 } : {}),
    fill: direction === 'hide' ? 'forwards' : 'none',
  });
}
