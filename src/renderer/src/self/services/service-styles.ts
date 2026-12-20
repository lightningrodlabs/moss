import { css } from 'lit';
import { infoAboutStyles } from '../../ui/info-about-styles.js';

/**
 * The shared shape of a service page in the Services dialog, so every
 * service reads the same way and a new one only has to supply its content.
 * `renderServicePage` in service-page.ts builds the frame.
 *
 * A page is a `.service-pane` column of `<section>`s. The first opens with
 * a `.service-heading` row — title, an optional `.info-icon` that opens an
 * about dialog (both styled by the shared info-about styles) and the
 * switch — followed by a `.service-note` line of explanation. Each later
 * section is one part (Setup, Tool access, Activity) under a `.service-part`
 * heading, holding `.service-rows` of `.service-row` cards, a
 * `.service-listbox` of one-line `.service-line` entries for longer lists,
 * or a `.service-empty` line. Diagnostics belong in `.service-details` inside
 * the about dialog's technical-details section, not on the pane itself.
 */
export const serviceStyles = css`
  ${infoAboutStyles}

  /* Fills the page and can shrink below its content, so long rows truncate instead of scrolling. */
  .service-pane {
    flex: 1;
    min-width: 0;
    padding: 0 20px;
    gap: 24px;
  }

  .service-heading {
    align-items: center;
    gap: 12px;
  }

  .service-heading h3 {
    margin: 0;
    flex: 1;
  }

  .service-part {
    margin: 0 0 8px 0;
    font-size: 13px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    opacity: 0.7;
  }

  .service-note {
    margin: 8px 0 0 0;
    opacity: 0.7;
    font-size: 13px;
    line-height: 1.5;
  }

  .service-rows {
    gap: 8px;
  }

  .service-row {
    padding: 10px 12px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--moss-color-text) 4%, transparent);
    align-items: center;
    gap: 12px;
  }

  .service-row-name {
    font-weight: 500;
  }

  .service-row-meta {
    font-size: 12px;
    opacity: 0.6;
  }

  /*
   * A bordered box of one-line entries that scrolls on its own, for lists
   * long enough that cards would push the rest of the pane off screen.
   */
  .service-listbox {
    border: 1px solid color-mix(in srgb, var(--moss-color-text) 12%, transparent);
    border-radius: 6px;
    max-height: 200px;
    overflow-y: auto;
  }

  .service-line {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 10px;
    min-height: 32px;
    border-bottom: 1px solid color-mix(in srgb, var(--moss-color-text) 7%, transparent);
  }

  .service-line:last-child {
    border-bottom: none;
  }

  .service-line-name {
    font-weight: 500;
    white-space: nowrap;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .service-line-meta {
    flex: 1;
    min-width: 0;
    font-size: 12px;
    opacity: 0.6;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .service-empty {
    margin: 0;
    opacity: 0.7;
    font-size: 13px;
  }

  /* About dialog: plain-language paragraphs above a technical-details turn-down. */

  .service-details {
    font-family: monospace;
    font-size: 12px;
    line-height: 1.6;
    text-align: left;
    padding: 8px 0 0 0;
  }

  .service-error {
    color: var(--moss-color-danger);
    font-family: monospace;
  }
`;
