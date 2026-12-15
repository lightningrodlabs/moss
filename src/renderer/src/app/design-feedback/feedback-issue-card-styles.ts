import { css } from 'lit';

/**
 * Thread role colours and the inline unread badge for feedback-issue-card.
 * Card shape, hover and the expanded border come from toolSettingsStyles so a
 * feedback card looks like a Tool card in group settings.
 */
export const feedbackIssueCardStyles = css`
  .title-bar {
    padding: 6px;
    border-radius: 12px;
    cursor: pointer;
    gap: 12px;
  }
  .title-bar:hover {
    background: var(--moss-color-surface-sunken);
  }
  .summary {
    flex: 1;
    min-width: 0;
    align-items: flex-start;
  }
  .title-row {
    max-width: 100%;
  }
  .title {
    font-size: 14px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .feedback-date {
    font-size: 12px;
    opacity: 0.6;
  }
  .details-container {
    margin-left: 6px;
  }
  .original {
    white-space: pre-wrap;
    font-size: 14px;
  }
  .comment {
    padding: 4px 8px;
    border-left: 3px solid transparent;
    font-size: 14px;
  }
  .comment.team {
    border-left-color: var(--moss-color-accent);
  }
  .comment.reporter {
    border-left-color: var(--moss-color-control-hover);
  }
  .comment.other {
    border-left-color: var(--moss-color-text-subtle);
  }
  .comment-author {
    font-weight: bold;
    font-size: 12px;
  }
  .deleted {
    font-style: italic;
    opacity: 0.6;
  }
  .notification-dot {
    font-weight: bold;
    background: var(--moss-color-accent);
    border-radius: 10px;
    height: 10px;
    min-width: 10px;
  }
  .urgent {
    height: 16px;
    min-width: 18px;
    border-radius: 4px;
    color: var(--moss-color-text-on-accent);
    font-size: 12px;
    padding: 0 4px;
  }
  .link {
    color: var(--moss-color-accent);
    font-size: 14px;
    white-space: nowrap;
  }
  .action-button {
    min-width: 140px;
    text-align: center;
  }
  .moss-button-secondary .dot-carousel {
    --carousel-color: var(--moss-color-text);
  }
`;
