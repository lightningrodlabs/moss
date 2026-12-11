import { css } from 'lit';

/** Cards and dialogs. */
export const surfaceStyles = css`
  /* moss-card */

  .moss-card {
    background: var(--moss-color-surface);
    border-radius: 20px;
    padding: 20px;
  }

  /* moss-dialog */

  .moss-dialog {
    color: var(--moss-color-text);
  }

  .moss-dialog::part(panel) {
    border-radius: 20px;
    background: var(--moss-color-surface);
  }

  .moss-dialog::part(title) {
    font-size: 26px;
    font-weight: 500;
    letter-spacing: -0.56px;
  }

  /* dialog-title */

  .dialog-title {
    font-size: 28px;
    font-weight: 500;
    letter-spacing: -0.56px;
    text-align: center;
  }
`;
