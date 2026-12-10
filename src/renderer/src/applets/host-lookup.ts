export interface HostLookupInputs {
  /** A main iframe of the applet has reported that it can answer messages. */
  hasReadyIframe: boolean;
  /** How many iframes of the applet are registered with the iframe store. */
  registeredIframeCount: number;
  /** An iframe element for the applet is present in the DOM. */
  domIframePresent: boolean;
}

export type HostLookupDecision = 'use-ready' | 'wait' | 'unavailable';

/**
 * Decides whether to use a ready iframe, wait for one that is loading, or give
 * up at once because the applet has no iframe at all (for example when its
 * group was never opened).
 */
export function decideHostLookup(inputs: HostLookupInputs): HostLookupDecision {
  if (inputs.hasReadyIframe) return 'use-ready';
  if (inputs.registeredIframeCount > 0 || inputs.domIframePresent) return 'wait';
  return 'unavailable';
}
