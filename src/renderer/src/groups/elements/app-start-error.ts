import { html, nothing } from 'lit';
import { AppInfo } from '@holochain/client';
import { appErrorReason } from '../applet-status.js';

/** A box with the error that made the conductor disable an app. Renders
 * nothing if the app has no such error. */
export function renderAppStartError(
  app: AppInfo | null | undefined,
  title: string,
): ReturnType<typeof html> | typeof nothing {
  const reason = appErrorReason(app);
  if (reason === undefined) return nothing;
  return html`
    <div
      role="alert"
      style="margin: 10px 0; padding: 12px 16px; border-radius: 8px; overflow-wrap: anywhere; color: var(--moss-color-text); background: color-mix(in srgb, var(--moss-color-danger) 18%, var(--moss-color-surface));"
    >
      <b>${title}</b> ${reason}
    </div>
  `;
}
