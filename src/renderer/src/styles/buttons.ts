import { css } from 'lit';

/** The standard Moss buttons and the mode switch. */
export const buttonStyles = css`
  /* Shoelace element styling */

  /* moss-button */

  .moss-button {
    all: unset;
    background: var(--moss-color-button-bg);
    border-radius: 16px;
    padding: 16px 20px;
    font-size: 18px;
    font-weight: 500;
    line-height: 20px;
    color: var(--moss-color-text-on-accent);
    cursor: pointer;
    text-align: center;
    --sl-color-neutral-0: var(--moss-color-button-bg);
    --sl-color-primary-50: var(--moss-color-button-bg-hover);
  }
  .moss-button:hover {
    background: var(--moss-color-button-bg-hover);
  }
  .moss-button:disabled {
    opacity: 0.4;
    background: var(--moss-color-button-bg-disabled);
    cursor: default;
  }

  .moss-button:focus-visible {
    outline: 2px solid var(--moss-color-accent);
  }

  /* moss-button-icon — small icon-only variant of moss-button.
     Same black/white treatment, just tighter padding and a smaller corner
     radius so an 18px glyph reads as a compact action button. */
  .moss-button-icon {
    all: unset;
    background: var(--moss-color-button-bg);
    color: var(--moss-color-text-on-accent);
    border-radius: 6px;
    padding: 8px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    --sl-color-neutral-0: var(--moss-color-button-bg);
    --sl-color-primary-50: var(--moss-color-button-bg-hover);
  }
  .moss-button-icon:hover {
    background: var(--moss-color-button-bg-hover);
  }
  .moss-button-icon:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .moss-button-icon:focus-visible {
    outline: 2px solid var(--moss-color-accent);
  }

  /* moss-button-secondary */

  .moss-button-secondary {
    all: unset;
    border-radius: 16px;
    padding: 14px 18px;
    font-size: 18px;
    font-weight: 500;
    line-height: 20px;
    color: var(--moss-color-text);
    border: 2px solid var(--moss-color-border-strong);
    cursor: pointer;
    background: transparent;
  }

  .moss-button-secondary:hover {
    background: var(--moss-color-surface-hover);
  }

  .moss-button-secondary:disabled {
    opacity: 0.4;
    cursor: default;
    background: transparent;
  }

  .moss-button-secondary:focus-visible {
    outline: 2px solid var(--moss-color-accent);
  }

  /* mode-switch: one row of exclusive choices, where picking one replaces
     the pane below it */

  .mode-switch {
    display: flex;
    gap: 4px;
    padding: 4px;
    border-radius: 10px;
    background: var(--moss-color-surface-muted);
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
    background: var(--moss-color-surface);
    opacity: 1;
    font-weight: 600;
  }
`;
