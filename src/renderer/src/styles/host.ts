import { css } from 'lit';

/** Font and Shoelace settings that every Moss component starts from. */
export const hostStyles = css`
  .default-font {
    font-family: 'Inter Variable', 'Aileron', 'Open Sans', 'Helvetica Neue', sans-serif;
  }

  :host {
    /* for cards */
    --sl-border-radius-medium: 6px;
    --sl-shadow-x-small: 1px 1px 5px 0 #9b9b9b; /* color-check-ignore: shadow */

    /* for buttons */
    --sl-input-border-radius-medium: 6px;

    --sl-input-height-large: 60px;

    /* Fonts */
    --sl-font-mono: 'Inter Variable', 'Aileron', 'Open Sans', 'Helvetica Neue', sans-serif;

    /* shoelace dialog overlay background */
    --sl-overlay-background-color: var(--moss-color-overlay);

    /* tooltip border radius */
    --sl-tooltip-border-radius: 8px;
  }
`;
