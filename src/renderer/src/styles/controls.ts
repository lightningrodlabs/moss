import { css } from 'lit';

/** Hover on the dark sidebars. A tint shows on any frame color, also a group theme's. */
export const sidebarHoverTint = css`color-mix(in srgb, var(--moss-palette-white) 20%, transparent)`;

/** Small controls: icon buttons, radio buttons, sidebar buttons, mini buttons and tabs. */
export const controlStyles = css`
  /* moss-hover-icon */

  .moss-hover-icon-button {
    all: unset;
    display: flex;
    flex-direction: row;
    align-items: center;
    cursor: pointer;
  }
  .moss-hover-icon-button:hover .moss-hover-icon-button-text {
    color: var(--moss-color-text);
  }
  .moss-hover-icon-button-text {
    color: transparent;
  }
  .moss-hover-icon-button-icon {
    border-radius: 8px;
    height: 24px;
  }
  .moss-hover-icon-button:hover .moss-hover-icon-button-icon {
    background: var(--moss-color-control-hover);
  }

  /* moss dialog close button */

  .moss-dialog-close-button {
    all: unset;
    display: flex;
    flex-direction: row;
    align-items: center;
    cursor: pointer;
    border-radius: 8px;
    height: 24px;
  }
  .moss-dialog-close-button:hover {
    background: var(--moss-color-control-hover);
  }

  /* moss dialog page indicator dots */

  .dialog-dot {
    height: 8px;
    width: 8px;
    border-radius: 50%;
    background-color: var(--moss-color-border);
  }

  /* radio button styles */
  sl-radio {
    --sl-color-neutral-0: var(--moss-color-button-bg);
    --sl-color-primary-600: var(--moss-color-control-hover);
    --sl-input-background-color: var(--moss-color-control-hover);
    --sl-color-primary-500: var(--moss-color-control-hover);
    --sl-input-background-color-hover: var(--moss-color-surface-hover);
  }

  /* sidebar buttons */

  .moss-sidebar-button {
    all: unset;
    cursor: pointer;
    height: 48px;
    width: 48px;
    color: #fff; /* color-check-ignore: on the app frame, which is dark in both schemes */
    border-radius: 12px;
  }

  .moss-sidebar-button:hover {
    background: ${sidebarHoverTint};
  }

  .moss-sidebar-button:focus-visible {
    outline: 2px solid var(--moss-color-accent);
    background: ${sidebarHoverTint};
  }

  .install-button {
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 8px;
    border: solid 2px;
    border-color: var(--moss-color-border-strong);
    color: var(--moss-color-text);
    background-color: var(--moss-color-surface);
    font-style: normal;
    font-size: 14px;
    line-height: 16px;
    padding: 8px 10px;
  }

  .install-button:hover {
    color: var(--moss-color-text-on-accent);
    background-color: var(--moss-color-button-bg);
  }

  .moss-mini-button-primary,
  .moss-mini-button-secondary {
    display: flex;
    height: 32px;
    align-items: center;
    justify-content: center;
    border-radius: 8px;
    border: solid 2px;
    font-style: normal;
    font-size: 14px;
    line-height: 16px;
    padding: 8px 10px;
    cursor: pointer;
  }

  .moss-mini-button-secondary {
    border-color: var(--moss-color-border-strong);
    color: var(--moss-color-text);
    background-color: var(--moss-color-surface);
  }

  .moss-mini-button-secondary:hover {
    background-color: var(--moss-color-surface-hover);
  }

  .moss-mini-button-primary:hover {
    background-color: var(--moss-color-button-bg-hover);
  }

  .moss-mini-button-primary {
    border-color: var(--moss-color-button-bg);
    color: var(--moss-color-text-on-accent);
    background-color: var(--moss-color-button-bg);
  }

  .moss-mini-button-disabled {
    opacity: 0.4;
    pointer-events: none;
    cursor: 'not-allowed';
  }

  .tab-bar {
    border-bottom: 2px solid var(--moss-color-border-subtle);
    /* margin-bottom: -2px; */
  }

  .tab {
    all: unset;
    display: flex;
    flex-direction: row;
    align-items: center;
    height: 38px;
    padding: 0 12px;
    cursor: pointer;
    margin-bottom: -2px;
    border-bottom: 2px solid transparent;
    white-space: nowrap;
  }

  .tab:focus-visible {
    background: var(--moss-color-accent-subtle);
  }

  .tab:hover {
    color: var(--moss-color-accent);
    border-bottom: 2px solid var(--moss-color-accent);
  }

  .tab-selected {
    border-bottom: 2px solid var(--moss-color-accent);
    color: var(--moss-color-accent);
  }
`;
