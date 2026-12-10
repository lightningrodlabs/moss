import { css } from 'lit';

/** Cards and dialogs. */
export const surfaceStyles = css`
  /* moss-card */

  .moss-card {
    background: white;
    border-radius: 20px;
    padding: 20px;
  }

  /* moss-dialog */

  .moss-dialog {
    color: black;
  }

  .moss-dialog::part(panel) {
    border-radius: 20px;
    background: white;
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
