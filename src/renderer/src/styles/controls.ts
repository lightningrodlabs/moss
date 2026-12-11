import { css } from 'lit';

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
    color: black;
  }
  .moss-hover-icon-button-text {
    color: transparent;
  }
  .moss-hover-icon-button-icon {
    border-radius: 8px;
    height: 24px;
  }
  .moss-hover-icon-button:hover .moss-hover-icon-button-icon {
    background: var(--moss-main-green);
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
    background: var(--moss-main-green);
  }

  /* moss dialog page indicator dots */

  .dialog-dot {
    height: 8px;
    width: 8px;
    border-radius: 50%;
    background-color: #d9d9d9;
  }

  /* radio button styles */
  sl-radio {
    /* --sl-input-background-color: var(--moss-main-green); */
    --sl-color-neutral-0: black;
    --sl-color-primary-600: var(--moss-main-green);
    --sl-input-background-color: var(--moss-main-green);
    --sl-color-primary-500: var(--moss-main-green);
    --sl-input-background-color-hover: var(--moss-light-green);
  }

  /* sidebar buttons */

  .moss-sidebar-button {
    all: unset;
    cursor: pointer;
    height: 48px;
    width: 48px;
    color: #fff;
    border-radius: 12px;
  }

  .moss-sidebar-button:hover {
    background: var(--moss-dark-button);
  }

  .moss-sidebar-button:focus-visible {
    outline: 2px solid var(--moss-purple);
    background: var(--moss-dark-button);
  }

  .install-button {
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 8px;
    border: solid 2px;
    border-color: black;
    color: black;
    background-color: white;
    font-style: normal;
    font-size: 14px;
    line-height: 16px;
    padding: 8px 10px;
  }

  .install-button:hover {
    color: white;
    background-color: black;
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
    border-color: black;
    color: black;
    background-color: white;
  }

  .moss-mini-button-secondary:hover {
    background-color: #a5a5a5;
  }

  .moss-mini-button-primary:hover {
    background-color: #7a7a7a;
  }

  .moss-mini-button-primary {
    border-color: black;
    color: white;
    background-color: black;
  }

  .moss-mini-button-disabled {
    opacity: 0.4;
    pointer-events: none;
    cursor: 'not-allowed';
  }

  .tab-bar {
    border-bottom: 2px solid var(--moss-grey-light);
    /* margin-bottom: -2px; */
  }

  .tab {
    all: unset;
    display: flex;
    flex-direction: row;
    align-items: center;
    height: 38px;
    padding: 0 20px;
    cursor: pointer;
    margin-bottom: -2px;
    border-bottom: 2px solid transparent;
    white-space: nowrap;
  }

  .tab:focus-visible {
    background: var(--moss-purple-semi-transparent);
  }

  .tab:hover {
    color: var(--moss-purple);
    border-bottom: 2px solid var(--moss-purple);
  }

  .tab-selected {
    border-bottom: 2px solid var(--moss-purple);
    color: var(--moss-purple);
  }
`;
