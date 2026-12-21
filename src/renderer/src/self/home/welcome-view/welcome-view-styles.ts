import { css } from 'lit';

/** The styles of the home page: the welcome message, the quote, and the stream of updates and notifications. */
export const welcomeViewStyles = css`
  :host {
    display: flex;
    flex: 1;
    position: relative;
    /* The narrow-layout rules below follow the width of the home page itself,
       which the side drawer narrows as well as the window. */
    container-type: inline-size;
    border-radius: 5px 0 0 0;
    /* opacity: 0.8; */
    background: url('/mosshome.jpg') no-repeat center center fixed;
    background-size: cover;
    height: 100%;
  }

  /* The same place by moonlight, for the dark scheme. */
  :host-context(html[data-moss-color-scheme='dark']) {
    background-image: url('/mosshome-night.jpg');
  }

  .update-nav-list {
    top: calc(50% - 110px);
    /* Ends above the All streams button (10px from the bottom, 50px high) and
       scrolls when a short window cannot show every stream. */
    max-height: calc(50% + 110px - 70px);
    overflow-y: auto;
    scrollbar-width: thin;
    display: flex;
    flex-direction: column;
    gap: 4px;
    justify-content: flex-start;
    width: fit-content;
    align-items: center;
    z-index: 2;
    pointer-events: none;
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    transition:
      left 0.16s ease,
      transform 0.3s ease;
  }

  .update-nav-list.overflowing {
    pointer-events: auto;
  }

  .update-nav-list.left {
    left: 19px;
    transform: translateX(0);
    align-items: flex-start;
  }

  .notification-filter-header {
    display: inline-flex;
    padding: 16px 20px;
    width: fit-content;
    gap: 20px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--moss-color-surface) 80%, transparent);
    transition: background 0.3s ease;
    pointer-events: auto;
    cursor: pointer;
  }

  .notification-filter-header:hover,
  .notification-filter-header.selected {
    background: var(--moss-color-surface);
  }

  .collapsed-section-header {
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    padding: 12px 20px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--moss-color-surface) 50%, transparent);
    cursor: pointer;
    transition: background 0.2s ease;
    width: 510px;
    margin: 4px 0;
    z-index: 2;
    position: relative;
  }

  .collapsed-section-header:hover {
    background: color-mix(in srgb, var(--moss-color-surface) 80%, transparent);
  }

  .collapsed-section-info {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .collapsed-section-label {
    font-weight: 500;
    color: var(--moss-color-text);
  }

  .collapsed-section-count {
    font-size: 12px;
    color: color-mix(in srgb, var(--moss-color-text) 60%, transparent);
  }

  .mark-unread-button {
    padding: 8px 12px;
    border-radius: 8px;
    border: none;
    background: color-mix(in srgb, var(--moss-color-text) 10%, transparent);
    color: var(--moss-color-text);
    cursor: pointer;
    font-size: 12px;
    transition: background 0.2s ease;
    pointer-events: auto;
    z-index: 3;
  }

  .mark-unread-button:hover {
    background: color-mix(in srgb, var(--moss-color-text) 20%, transparent);
  }

  .section-header {
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: center;
    gap: 8px;
    width: 100%;
    position: relative;
    z-index: 2;
  }

  .section-header .mark-read-button {
    position: absolute;
    right: 16px;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    border: none;
    background: transparent;
    color: color-mix(in srgb, var(--moss-color-text) 40%, transparent);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    transition:
      background 0.2s ease,
      color 0.2s ease,
      opacity 0.2s ease;
    opacity: 0;
    z-index: 3;
    pointer-events: auto;
  }

  .scroll-section:hover .section-header .mark-read-button {
    opacity: 1;
  }

  .section-header .mark-read-button:hover {
    background: color-mix(in srgb, var(--moss-color-text) 10%, transparent);
    color: var(--moss-color-text);
  }

  .show-read-button {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 12px 20px;
    margin: 8px 0;
    border: 1px dashed color-mix(in srgb, var(--moss-color-text) 30%, transparent);
    border-radius: 12px;
    background: transparent;
    color: color-mix(in srgb, var(--moss-color-text) 60%, transparent);
    font-size: 14px;
    cursor: pointer;
    transition:
      background 0.2s ease,
      border-color 0.2s ease,
      color 0.2s ease;
    width: 100%;
    position: relative;
    z-index: 5;
  }

  .show-read-button:hover {
    background: color-mix(in srgb, var(--moss-color-text) 5%, transparent);
    border-color: color-mix(in srgb, var(--moss-color-text) 50%, transparent);
    color: color-mix(in srgb, var(--moss-color-text) 80%, transparent);
  }

  .read-notifications-wrapper {
    display: grid;
    transition:
      grid-template-rows 0.3s ease-out,
      opacity 0.3s ease-out;
  }

  .read-notifications-wrapper.collapsed {
    grid-template-rows: 0fr;
    opacity: 0;
  }

  .read-notifications-wrapper.expanded {
    grid-template-rows: 1fr;
    opacity: 1;
  }

  .read-notifications-content {
    overflow: hidden;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .flex-scrollable-container {
    display: flex;
    flex-direction: column;
    overflow-y: scroll;
    /* scroll-snap-type: y mandatory; */
    /* height: 100vh; */
    scrollbar-width: none; /* Firefox */
    -ms-overflow-style: none; /* IE/Edge */
    z-index: 1;
  }

  .flex-scrollable-container::-webkit-scrollbar {
    display: none; /* Chrome, Safari, Opera */
  }

  .fixed-section {
    position: fixed;
    width: calc(100% - 90px);
    height: 300px;
    display: flex;
    justify-content: center;
    align-items: center;
    z-index: 1;
    pointer-events: none;
  }

  .scrollable-sections-container {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    margin-top: 100vh;
    margin-bottom: 50vh;
    z-index: 1;
  }

  .scroll-section {
    display: flex;
    flex-direction: column;
    align-items: center;
    flex-shrink: 0;
    transition: all 0.3s ease;
    border-radius: 28px;
    width: 556px;
    background: color-mix(in srgb, var(--moss-color-surface) 30%, transparent);
    backdrop-filter: blur(12px);
  }

  .scroll-section .ellipse {
    position: absolute;
  }

  .scroll-section .mini-button {
    display: flex;
    z-index: 1;
    width: 100%;
    padding: 8px 10px;
    margin: 8px;
    justify-content: center;
    align-items: center;
    gap: 10px;
  }

  .software-updates-content {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    width: 100%;
  }

  .moss-update-available-container {
    border-radius: 20px;
    padding: 16px;
    width: 540px;
    box-sizing: border-box;
    border: 1px solid var(--moss-color-surface);
    background: linear-gradient(
      180deg,
      var(--moss-color-gradient-top) 18.05%,
      var(--moss-color-gradient-bottom) 99.92%
    );
    color: var(--moss-color-text);
  }

  .moss-update-header {
    display: flex;
    flex-direction: row;
    gap: 16px;
    align-items: stretch;
  }

  .moss-update-content {
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex: 1;
    justify-content: space-between;
  }

  .moss-update-title-row {
    display: flex;
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
    width: 100%;
  }

  .moss-update-buttons {
    display: flex;
    width: 100%;
    margin-top: 8px;
    gap: 8px;
  }

  .install-moss-update-button {
    display: flex;
    width: 100%;
    padding: 8px 10px;
    justify-content: center;
    border-radius: 8px;
    background: var(--moss-color-button-bg);
    color: var(--moss-color-text-on-accent);
    font-size: 12px;
    font-style: normal;
    font-weight: 500;
    cursor: pointer;
  }

  .install-moss-update-button:hover {
    background: color-mix(
      in srgb,
      var(--moss-color-button-bg) 80%,
      var(--moss-color-text-on-accent)
    );
  }

  .whats-new-button {
    display: flex;
    width: 100%;
    padding: 8px 10px;
    justify-content: center;
    border-radius: 8px;
    background: color-mix(in srgb, var(--moss-color-text) 10%, transparent);
    color: var(--moss-color-text);
    font-size: 12px;
    font-style: normal;
    font-weight: 500;
    cursor: pointer;
  }

  .whats-new-button:hover {
    background: color-mix(in srgb, var(--moss-color-text) 20%, transparent);
  }

  .moss-update-title {
    color: var(--moss-color-text);
    font-size: 20px;
    font-style: normal;
    font-weight: 500;
    line-height: 24px;
    letter-spacing: -0.4px;
  }

  .moss-update-release-notes-preview {
    position: relative;
    cursor: pointer;
    margin-bottom: 4px;
  }

  .moss-update-release-notes {
    color: var(--moss-color-text);
    font-size: 14px;
    font-style: normal;
    font-weight: 400;
    line-height: 20px;
    opacity: 0.6;
    max-height: 76px;
    overflow: hidden;
    -webkit-mask-image: linear-gradient(to bottom, currentColor 45%, transparent 100%);
    mask-image: linear-gradient(to bottom, currentColor 45%, transparent 100%);
  }

  .moss-update-release-notes :first-child {
    margin-top: 0;
  }

  .moss-update-release-notes h1,
  .moss-update-release-notes h2,
  .moss-update-release-notes h3,
  .moss-update-release-notes h4 {
    font-size: 14px;
    font-weight: 600;
    margin: 0 0 4px;
  }

  .moss-update-release-notes p {
    margin: 0 0 4px;
  }

  .moss-update-release-notes ul,
  .moss-update-release-notes ol {
    padding-left: 18px;
    margin: 0 0 4px;
  }

  .moss-update-release-notes-more {
    position: absolute;
    bottom: 0;
    left: 0;
    color: var(--moss-color-text);
    opacity: 0.6;
    font-size: 16px;
    font-weight: 700;
    line-height: 12px;
    pointer-events: none;
  }

  .tool-updates-container {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 8px;
  }

  .notifications-column {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 8px;
  }

  .tool-update-outer {
    position: relative;
    display: flex;
    flex-direction: row;
    align-items: top;
    justify-content: space-between;
    gap: 8px;
    padding: 8px;
    width: 524px;
    border-radius: 20px;
    background: var(--moss-color-surface);
  }

  .install-tool-overlay {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    border-radius: 20px;
    background: transparent;
    z-index: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
    transition: background 0.3s ease;
  }

  .install-tool-overlay > sl-button {
    opacity: 0;
    pointer-events: auto;
    transition: opacity 0.3s ease;
  }

  .install-tool-overlay > sl-button::part(base) {
    background: var(--moss-color-accent);
    border-color: var(--moss-color-accent);
    color: var(--moss-color-text-on-accent);
  }

  .install-tool-overlay > sl-button::part(base):hover {
    background: color-mix(in srgb, var(--moss-color-accent) 80%, var(--moss-color-text-on-accent));
    border-color: color-mix(
      in srgb,
      var(--moss-color-accent) 80%,
      var(--moss-color-text-on-accent)
    );
    color: var(--moss-color-text-on-accent);
  }

  .tool-update-outer:not(.suppressed):hover .install-tool-overlay,
  .tool-update-outer.updating .install-tool-overlay {
    background: color-mix(in srgb, var(--moss-color-accent) 40%, transparent);
    z-index: 1;
  }

  .tool-update-outer:not(.suppressed):hover .install-tool-overlay > sl-button,
  .tool-update-outer.updating .install-tool-overlay > sl-button {
    opacity: 1;
  }

  .update-all-row {
    display: flex;
    justify-content: flex-end;
    margin-bottom: 4px;
  }

  .update-all-button::part(base) {
    background: var(--moss-color-accent);
    border-color: var(--moss-color-accent);
    color: var(--moss-color-text-on-accent);
  }

  .update-all-button::part(base):hover {
    background: color-mix(in srgb, var(--moss-color-accent) 80%, var(--moss-color-text-on-accent));
    border-color: color-mix(
      in srgb,
      var(--moss-color-accent) 80%,
      var(--moss-color-text-on-accent)
    );
    color: var(--moss-color-text-on-accent);
  }

  .tool-update-left-center {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 8px;
  }

  .tool-update-left {
    display: flex;
  }

  .tool-update-center {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .tool-update-title {
    color: var(--moss-color-text);
    font-size: 16px;
    font-style: normal;
    font-weight: 600;
    line-height: 24px; /* 150% */
  }

  .tool-update-version {
    color: color-mix(in srgb, var(--moss-color-text) 40%, transparent);
    font-size: 12px;
    font-style: normal;
    font-weight: 500;
    line-height: 16px; /* 133.333% */
  }

  .tool-update-tags {
    display: flex;
    gap: 4px;
  }

  .tool-update-tags > span {
    display: inline-flex;
    padding: 2px 8px;
    align-items: center;
    gap: 4px;
    border-radius: 3px;
    background: var(--moss-color-surface-hover);
  }

  .tool-update-tags > span:nth-child(1) {
    background: var(--moss-color-control-hover);
  }

  .tool-update-right {
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 150px;
  }

  .tool-update-right > span {
    color: var(--moss-color-text);
    font-family: 'Inter Variable';
    font-size: 16px;
    font-style: normal;
    font-weight: 600;
    line-height: 24px; /* 150% */
  }

  .quote-of-the-day-container {
    position: absolute;
    top: 0;
    margin-top: 20px;
    pointer-events: auto;
  }

  .quote-of-the-day {
    display: inline-flex;
    width: 400px;
    padding: 12px 24px;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--moss-color-surface) 70%, transparent);
    transition: background 0.3s ease;
  }

  .quote-of-the-day > p {
    white-space: pre-line;
  }

  /* The reload button sits to the right of the quote, so the quote stays centered. */
  .quote-row {
    position: relative;
  }

  .quote-row:hover > .quote-of-the-day {
    background: var(--moss-color-surface);
  }

  .quote-buttons {
    position: absolute;
    left: 100%;
    top: 50%;
    transform: translateY(-50%);
    margin-left: 6px;
    display: flex;
    gap: 4px;
    justify-content: center;
    opacity: 0;
    transition: opacity 0.3s ease;
  }

  .quote-buttons > sl-tooltip > button {
    display: inline-flex;
    padding: 4px 6px;
    justify-content: center;
    align-items: center;
    gap: 4px;
    border-radius: 8px;
    background: var(--moss-color-surface);
    color: var(--moss-color-text);
    border: 0;
    cursor: pointer;
    transition: background 0.3s ease;
    font-weight: 500;
  }

  .quote-buttons > sl-tooltip > button:hover {
    background: var(--moss-color-accent);
    color: var(--moss-color-text-on-accent);
  }

  .cross-group-tools-block {
    margin-top: 10px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
  }

  /* Says why only some tools appear here, while the icons are hovered or focused. */
  .cross-group-tools-caption {
    opacity: 0;
    transition: opacity 0.3s ease;
    font-size: 12px;
    color: var(--moss-color-text);
    padding: 2px 8px;
    border-radius: 8px;
    background: color-mix(in srgb, var(--moss-color-surface) 55%, transparent);
  }

  .cross-group-tools-block:hover > .cross-group-tools-caption,
  .cross-group-tools-block:focus-within > .cross-group-tools-caption {
    opacity: 1;
  }

  .cross-group-tools {
    display: flex;
    gap: 12px;
    justify-content: center;
    flex-wrap: wrap;
  }

  /* A translucent tile with a soft glow lifts each icon off the photo. */
  .cross-group-tool {
    all: unset;
    cursor: pointer;
    display: flex;
    padding: 6px;
    border-radius: 14px;
    background: color-mix(in srgb, var(--moss-color-surface) 55%, transparent);
    box-shadow: 0 0 14px 2px color-mix(in srgb, var(--moss-color-surface) 70%, transparent);
    transition:
      background 0.2s ease,
      box-shadow 0.2s ease,
      transform 0.2s ease;
  }

  .cross-group-tool:hover {
    background: color-mix(in srgb, var(--moss-color-surface) 85%, transparent);
    box-shadow: 0 0 18px 4px var(--moss-color-surface);
    transform: scale(1.06);
  }

  .cross-group-tool:focus-visible {
    outline: 2px solid var(--moss-color-accent);
  }

  .top-right-slot {
    display: block;
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 100;
  }

  .quote-row:hover > .quote-buttons {
    opacity: 1;
  }

  .quote-of-the-day > p {
    color: var(--moss-color-text);
    text-align: center;
    font-family: 'Mossville-v2';
    font-size: 18px;
    font-style: normal;
    font-weight: 400;
    line-height: 91%; /* 16.38px */
    letter-spacing: -0.54px;
    margin: 0;
  }

  .quote-of-the-day > div {
    color: var(--moss-color-text);
    text-align: center;
    font-family: 'Libre Baskerville';
    font-size: 14px;
    font-style: italic;
    font-weight: 400;
    line-height: 16px; /* 114.286% */
  }

  .welcome-message-highlight {
    position: absolute;
    top: calc(25vh - 185px);
    width: 952px;
    height: 348px;
    border-radius: 100%;
    opacity: 0.5;
    background: var(--moss-color-surface);
    filter: blur(100px);
  }

  .welcome-message {
    position: absolute;
    top: calc(25vh - 60px);
    color: var(--moss-color-text);
    text-align: center;
    font-family: Mossville-v2;
    font-size: 48px;
    font-style: normal;
    font-weight: 400;
    line-height: 91%; /* 43.68px */
    letter-spacing: -1.44px;
    z-index: 1;
  }

  /* Keeps the greeting clear of the cross-group tool icons under the quote. */
  .welcome-message.below-tools {
    top: max(calc(25vh - 60px), 168px);
  }

  .moss-icon {
    width: 160px;
    height: 160px;
    border-radius: 15px;
    box-shadow: 0 0 2px 2px var(--moss-color-shadow);
  }

  li {
    margin-top: 12px;
  }

  .feedback-btn {
    all: unset;
    position: absolute;
    top: 8px;
    left: 8px;
    z-index: 100;
    background: color-mix(in srgb, var(--moss-color-button-bg) 60%, transparent);
    border-radius: 6px;
    padding: 6px 12px;
    font-size: 14px;
    font-weight: 500;
    line-height: 20px;
    color: var(--moss-color-text-on-accent);
    cursor: pointer;
    text-align: center;
    transition: background 0.2s;
  }
  .feedback-label {
    margin-left: 5px;
  }
  /* The quote moves below the corner buttons once it would run into them. */
  @container (max-width: 780px) {
    .quote-of-the-day-container {
      margin-top: 56px;
    }
    .welcome-message {
      top: max(calc(25vh - 60px), 148px);
    }
    .welcome-message.below-tools {
      top: max(calc(25vh - 60px), 212px);
    }
  }
  /* The quote fits the page, and Feedback leaves room for the corner buttons. */
  @container (max-width: 480px) {
    .quote-of-the-day {
      width: calc(100cqw - 80px);
    }
    /* No room beside the quote, so the reload button sits on its edge. */
    .quote-buttons {
      left: auto;
      right: -13px;
      margin-left: 0;
    }
    .feedback-label {
      display: none;
    }
  }
  .feedback-btn:hover {
    background: color-mix(in srgb, var(--moss-color-button-bg) 80%, transparent);
  }
  .feedback-btn:disabled {
    opacity: 0.4;
    background: var(--moss-color-button-bg-disabled);
    cursor: default;
  }

  .feedback-btn:focus-visible {
    outline: 2px solid var(--moss-color-accent);
  }

  .design-feedback-section {
    background: color-mix(in srgb, var(--moss-color-surface-raised) 10%, transparent);
    border-radius: 10px;
    padding: 16px;
  }

  .changelog-content {
    font-size: 14px;
    line-height: 1.6;
    max-height: 400px;
    overflow-y: auto;
  }

  .changelog-content h1,
  .changelog-content h2,
  .changelog-content h3 {
    margin-top: 16px;
    margin-bottom: 8px;
  }

  .changelog-content h1:first-child,
  .changelog-content h2:first-child,
  .changelog-content h3:first-child {
    margin-top: 0;
  }

  .changelog-content ul,
  .changelog-content ol {
    padding-left: 20px;
    margin: 8px 0;
  }

  .changelog-content li {
    margin: 4px 0;
  }

  .changelog-content p {
    margin: 8px 0;
  }

  .changelog-content code {
    background: color-mix(in srgb, var(--moss-color-text) 10%, transparent);
    padding: 2px 6px;
    border-radius: 4px;
    font-family: monospace;
  }

  .update-date {
    font-size: 14px;
    opacity: 0.6;
    white-space: nowrap;
  }

  .feed {
    max-height: calc(100vh - 200px);
    overflow-y: auto;
  }

  /* Notification card styles (shared structure for applet and group notifications) */
  .notification-card {
    display: flex;
    flex-direction: row;
    width: 540px;
    min-height: 64px;
    border-radius: 20px;
    background: var(--moss-color-surface);
    color: var(--moss-color-text);
    position: relative;
    cursor: pointer;
  }

  .notification-left {
    padding: 6px;
    width: 64px;
    display: flex;
    align-items: center;
  }

  .notification-center {
    flex: 1;
    padding: 12px;
    max-width: 330px;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--moss-color-text);
    font-size: 14px;
    line-height: 20px;
  }

  .notification-right {
    position: absolute;
    right: 0;
    top: 0;
    bottom: 0;
    width: 320px;
    border-radius: 20px;
    padding: 24px;
    padding-right: 16px;
    display: flex;
    align-items: center;
    justify-content: right;
    pointer-events: none;
  }

  .notification-right::before {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, transparent 0%, var(--moss-color-control-hover) 46.63%);
    opacity: 0;
    transition: opacity 0.2s ease;
  }

  .notification-card:hover > .notification-right::before {
    opacity: 1;
  }

  .notification-date {
    font-size: 0.9em;
    color: var(--moss-color-accent);
    position: absolute;
    z-index: 1;
    transition: opacity 0.2s ease;
  }

  .notification-buttons {
    z-index: 1;
    opacity: 0;
    transition: opacity 0.2s ease;
    pointer-events: none;
    display: flex;
    gap: 4px;
  }

  .notification-buttons button {
    background: var(--moss-color-surface);
    color: var(--moss-color-text);
    cursor: pointer;
    display: flex;
    padding: 8px 10px;
    justify-content: center;
    align-items: center;
    gap: 10px;
    border-radius: 8px;
    border: none;
    transition:
      background 0.1s ease,
      color 0.1s ease;
  }

  .notification-buttons button:hover {
    background: var(--moss-color-text);
    color: var(--moss-color-text-on-accent);
  }

  .notification-buttons button:hover svg path {
    fill: var(--moss-color-text-on-accent);
  }

  .notification-card:hover .notification-buttons {
    opacity: 1;
    pointer-events: auto;
  }

  .notification-card:hover .notification-date {
    opacity: 0;
  }

  /* Group notification specific icon styles */
  .notification-group-icon {
    height: 48px;
    width: 48px;
    margin-bottom: -2px;
    margin-right: 3px;
    border-radius: 8px;
    object-fit: cover;
  }

  .notification-group-icon-placeholder {
    height: 48px;
    width: 48px;
    margin-bottom: -2px;
    margin-right: 3px;
    border-radius: 8px;
    background: var(--moss-color-control-hover);
  }

  .all-streams-button {
    display: inline-flex;
    padding: 16px 20px;
    gap: 20px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--moss-color-button-bg) 50%, transparent);
    color: var(--moss-color-text-on-accent);
    cursor: pointer;
    font-weight: 500;
    margin-top: 20px;
  }

  .all-streams-button:hover {
    background: color-mix(in srgb, var(--moss-color-button-bg) 70%, transparent);
  }

  .moss-news-column {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 8px;
  }

  .moss-news-card {
    display: flex;
    flex-direction: column;
    width: 540px;
    border-radius: 20px;
    background: var(--moss-color-surface);
    color: var(--moss-color-text);
    padding: 16px;
    gap: 12px;
    box-sizing: border-box;
  }

  .moss-news-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .moss-news-date {
    color: var(--moss-color-accent);
    font-size: 14px;
  }

  .moss-news-body {
    font-size: 14px;
    line-height: 1.5;
  }

  .moss-news-body a {
    color: var(--moss-color-accent);
    text-decoration: underline;
  }

  .moss-news-body a:hover {
    opacity: 0.8;
  }

  .link-preview-card {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 12px;
    padding: 12px;
    border-radius: 12px;
    background: var(--moss-color-control-hover);
    text-decoration: none;
    color: var(--moss-color-text);
    transition: background 0.2s ease;
    margin-top: 8px;
  }

  .link-preview-card:hover {
    background: color-mix(in srgb, var(--moss-color-control-hover) 90%, var(--moss-color-text));
  }

  .link-preview-favicon {
    width: 48px;
    height: 48px;
    border-radius: 8px;
    background: var(--moss-color-surface);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    overflow: hidden;
  }

  .link-preview-favicon img {
    width: 32px;
    height: 32px;
    object-fit: contain;
  }

  .link-preview-content {
    display: flex;
    flex-direction: column;
    gap: 4px;
    overflow: hidden;
  }

  .link-preview-domain {
    font-size: 12px;
    font-weight: 500;
    color: var(--moss-color-text);
  }

  .link-preview-url {
    font-size: 11px;
    color: color-mix(in srgb, var(--moss-color-text) 60%, transparent);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .all-streams-button.fixed {
    position: absolute;
    bottom: 10px;
    left: 50%;
    transform: translateX(-50%);
    margin-top: 0;
    z-index: 10;
    transition:
      left 0.16s ease,
      transform 0.3s ease;
  }

  .all-streams-button.fixed.left {
    left: 19px;
    transform: translateX(0);
  }

  .experimental-anchor {
    position: absolute;
    bottom: 16px;
    right: 16px;
    z-index: 10;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 8px;
  }

  .experimental-anchor sl-tooltip::part(body) {
    text-align: center;
  }

  .experimental-button {
    all: unset;
    position: relative;
    width: 72px;
    height: 72px;
    border-radius: 16px;
    /* Translucent like the corner buttons in home-actions.ts, per scheme. */
    background: color-mix(in srgb, var(--moss-color-button-bg) 35%, transparent);
    color: var(--moss-color-text-on-accent);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 2;
  }

  .experimental-button:hover {
    background: color-mix(in srgb, var(--moss-color-button-bg) 60%, transparent);
  }

  :host-context(html[data-moss-color-scheme='dark']) .experimental-button {
    background: color-mix(in srgb, var(--moss-color-button-bg) 60%, transparent);
  }

  :host-context(html[data-moss-color-scheme='dark']) .experimental-button:hover {
    background: color-mix(in srgb, var(--moss-color-button-bg) 80%, transparent);
  }

  .experimental-button:focus-visible {
    outline: 2px solid var(--moss-color-accent);
  }

  .experimental-glow {
    position: absolute;
    bottom: -96px;
    right: -96px;
    width: 264px;
    height: 264px;
    border-radius: 264px;
    background: radial-gradient(50% 50% at 50% 50%, var(--moss-color-accent) 0%, transparent 100%);
    opacity: 0;
    z-index: 1;
    pointer-events: none;
    transition:
      opacity 0.2s ease,
      height 0.2s ease,
      bottom 0.2s ease;
  }

  .experimental-anchor:hover > .experimental-glow {
    opacity: 0.7;
  }

  .experimental-anchor.anchor-open > .experimental-glow {
    opacity: 0.7;
    height: calc(100% + 192px);
    bottom: -96px;
  }

  .experimental-dropdown {
    display: flex;
    flex-direction: column;
    gap: 8px;
    z-index: 1;
  }

  .home-menu-item {
    all: unset;
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 16px;
    padding: 16px 20px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--moss-color-button-bg) 50%, transparent);
    backdrop-filter: blur(10px);
    color: var(--moss-color-text-on-accent);
    cursor: pointer;
    white-space: nowrap;
  }

  .home-menu-item:hover {
    background: color-mix(in srgb, var(--moss-color-button-bg) 70%, transparent);
  }

  .home-menu-item:focus-visible {
    outline: 2px solid var(--moss-color-accent);
  }

  .exp-menu-item-label {
    font-family: 'Inter Variable', sans-serif;
    font-weight: 500;
    font-size: 18px;
    color: var(--moss-color-text-on-accent);
  }
`;
