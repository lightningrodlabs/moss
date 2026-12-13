import { css } from 'lit';

/** The styles of the theme editor, apart from the shared Moss styles. */
export const themeEditorStyles = css`
  sl-input {
    margin-bottom: 10px;
  }
  .field {
    margin: 4px 0 10px 0;
    gap: 6px;
  }
  .field-label {
    font-size: 14px;
  }
  .files {
    gap: 8px;
    margin-bottom: 6px;
  }
  .link {
    all: unset;
    align-self: flex-start;
    cursor: pointer;
    font-size: 12px;
    text-decoration: underline;
    color: var(--moss-color-text-muted);
  }
  .link:focus-visible {
    outline: 2px solid var(--moss-color-focus-ring);
  }
  .note {
    font-size: 12px;
    color: var(--moss-color-text-muted);
  }
  .group-title {
    margin: 14px 0 4px 0;
    font-size: 13px;
    font-weight: 600;
  }
  .role {
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 44px;
  }
  .role-text {
    min-width: 0;
  }
  .role-name {
    font-family: monospace;
    font-size: 13px;
  }
  .contrast-mark {
    vertical-align: -2px;
    color: var(--moss-color-warning);
  }
  .contrast-count {
    margin-top: 10px;
  }
  .swatch {
    all: unset;
    box-sizing: border-box;
    width: 28px;
    height: 28px;
    margin-right: 2px;
    border-radius: 50%;
    cursor: pointer;
    border: 1px dashed var(--moss-color-border-strong);
  }
  .swatch:focus-visible {
    outline: 2px solid var(--moss-color-focus-ring);
  }
  .moss-roles {
    margin-top: 14px;
  }
  .group-update {
    gap: 6px;
    padding: 10px 0;
  }
  .group-update button {
    font-size: 14px;
    padding: 8px 16px;
    align-self: flex-start;
  }
  .role-purpose {
    font-size: 12px;
    color: var(--moss-color-text-muted);
  }
  .actions {
    justify-content: flex-end;
    gap: 8px;
    padding-top: 10px;
    border-top: 1px solid var(--moss-color-border);
  }
  .actions button {
    font-size: 14px;
    padding: 8px 16px;
  }
`;
