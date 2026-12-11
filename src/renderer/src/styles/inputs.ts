import { css } from 'lit';

/** Text inputs. */
export const inputStyles = css`
  /* moss-input */

  .moss-input {
    position: relative;
    /* For the label color to only show up on :focus-within the default color is transparent */
    /* color: transparent; */
    color: var(--moss-grey-dark);
    --sl-input-focus-ring-color: var(--moss-main-green);
    --sl-input-border-color-hover: var(--moss-dark-button);
    --sl-input-border-color-focus: var(--moss-dark-button);
    --sl-input-placeholder-color: var(--moss-grey-dark);
    --sl-input-height-medium: 52px;
  }
  .moss-input::part(base) {
    border-radius: 12px;
    border: 1px solid --moss-grey-light;
    font-size: 16px;
  }
  .moss-input::part(form-control-label) {
    position: absolute;
    z-index: 1;
    font-size: 12px;
    margin-left: 17px;
    margin-top: 3px;
  }
  .moss-input:focus-within {
    /* hide the placeholder */
    --sl-input-placeholder-color: transparent;
  }
  .moss-input::part(input) {
    color: black;
  }
  .moss-input::part(input):placeholder-shown {
    color: var(--moss-grey-dark);
    z-index: 1;
  }
  .moss-input::part(input):focus {
    /* let the label shine through */
    background: transparent;
    margin-top: 3px;
  }
  .moss-input::part(input):not(:placeholder-shown) {
    /* let the label shine through */
    background: transparent;
    margin-top: 3px;
  }
  .moss-input::part(form-control-help-text) {
    margin-left: 14px;
    color: var(--moss-purple);
    font-size: 12px;
  }

  /* moss-input-no-label */

  .moss-input-no-label {
    position: relative;
    /* For the label color to only show up on :focus-within the default color is transparent */
    /* color: transparent; */
    color: var(--moss-grey-dark);
    --sl-input-focus-ring-color: var(--moss-main-green);
    --sl-input-border-color-hover: var(--moss-dark-button);
    --sl-input-border-color-focus: var(--moss-dark-button);
    --sl-input-placeholder-color: var(--moss-grey-dark);
    --sl-input-height-medium: 52px;
  }
  .moss-input-no-label::part(base) {
    border-radius: 12px;
    border: 1px solid --moss-grey-light;
    font-size: 16px;
  }
`;
