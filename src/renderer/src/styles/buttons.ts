import { css } from 'lit';

/** The standard Moss buttons and the mode switch. */
export const buttonStyles = css`
  /* Shoelace element styling */

  /* moss-button */

  .moss-button {
    all: unset;
    background: black;
    border-radius: 16px;
    padding: 16px 20px;
    font-size: 18px;
    font-weight: 500;
    line-height: 20px;
    color: white;
    cursor: pointer;
    text-align: center;
    --sl-color-neutral-0: black;
    --sl-color-primary-50: #455b36;
  }
  .moss-button:hover {
    background: #455b36;
  }
  .moss-button:disabled {
    opacity: 0.4;
    background: var(--moss-grey-green);
    cursor: default;
  }

  .moss-button:focus-visible {
    outline: 2px solid var(--moss-purple);
  }

  /* moss-button-icon — small icon-only variant of moss-button.
     Same black/white treatment, just tighter padding and a smaller corner
     radius so an 18px glyph reads as a compact action button. */
  .moss-button-icon {
    all: unset;
    background: black;
    color: white;
    border-radius: 6px;
    padding: 8px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    --sl-color-neutral-0: black;
    --sl-color-primary-50: #455b36;
  }
  .moss-button-icon:hover {
    background: #455b36;
  }
  .moss-button-icon:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .moss-button-icon:focus-visible {
    outline: 2px solid var(--moss-purple);
  }

  /* moss-button-secondary */

  .moss-button-secondary {
    all: unset;
    border-radius: 16px;
    padding: 14px 18px;
    font-size: 18px;
    font-weight: 500;
    line-height: 20px;
    color: black;
    border: 2px solid #334128;
    cursor: pointer;
    background: transparent;
  }

  .moss-button-secondary:hover {
    background: #f2ffd8;
  }

  .moss-button-secondary:disabled {
    opacity: 0.4;
    cursor: default;
    background: transparent;
  }

  .moss-button-secondary:focus-visible {
    outline: 2px solid var(--moss-purple);
  }

  /* mode-switch: one row of exclusive choices, where picking one replaces
     the pane below it */

  .mode-switch {
    display: flex;
    gap: 4px;
    padding: 4px;
    border-radius: 10px;
    background: var(--moss-grey-light, rgba(0, 0, 0, 0.06));
  }

  .mode {
    all: unset;
    cursor: pointer;
    padding: 6px 18px;
    border-radius: 8px;
    font-size: 15px;
    opacity: 0.7;
  }

  .mode.selected {
    background: #fff;
    opacity: 1;
    font-weight: 600;
  }
`;
