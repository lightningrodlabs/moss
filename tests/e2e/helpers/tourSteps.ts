import { expect, type Page } from '@playwright/test';

/**
 * Steps of the UI tour that more than one capture module uses. They lean on
 * the private shapes of Moss components, like the rest of the tour.
 */

/**
 * Open a tool's details dialog by clicking its card title in the library.
 * Scoped to installable-tools .tool-title so it never matches the
 * library's filter <select> options (which carry the same tool-name text).
 * The @click handler lives on the .tool card; clicking the title bubbles up.
 */
export async function openToolCard(w: Page, toolName: string) {
  await w.locator('installable-tools .tool-title', { hasText: toolName }).first().click();
}

/** Click into the group's icon in the sidebar; assert group-home is showing. */
export async function enterGroup(w: Page) {
  await w.locator('groups-sidebar group-sidebar-button').first().click();
  await expect(w.locator('group-home')).toBeVisible({ timeout: 15_000 });
}

/** Reliable close for a moss-dialog: call its `.hide()` method directly. */
export async function hideDialog(w: Page, dialogId: string) {
  await w.locator(`#${dialogId}`).evaluate((el) => (el as unknown as { hide(): void }).hide());
  await expect(w.locator(`#${dialogId} sl-dialog[open]`)).toHaveCount(0, {
    timeout: 10_000,
  });
}

/**
 * Toggle the group-area-sidebar peers panel closed. expandPeersPanel uses
 * the same deep-DOM walk to find the toggle; here we reuse the click but
 * skip the "already open?" guard, since we want to close.
 */
export async function collapsePeersPanel(w: Page) {
  if ((await w.locator('group-peers-status').count()) === 0) return;
  await w.evaluate(() => {
    function findInDeepDom(root: Document | ShadowRoot, sel: string): Element | null {
      const direct = root.querySelector(sel);
      if (direct) return direct;
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot: ShadowRoot | null }).shadowRoot;
        if (sr) {
          const found = findInDeepDom(sr, sel);
          if (found) return found;
        }
      }
      return null;
    }
    const sidebar = findInDeepDom(document, 'group-area-sidebar');
    if (!sidebar) return;
    const root = (sidebar as Element & { shadowRoot: ShadowRoot | null }).shadowRoot;
    if (!root) return;
    const buttons = Array.from(root.querySelectorAll('button')) as HTMLButtonElement[];
    const toggle = buttons.find((b) => /online/i.test(b.textContent ?? ''));
    toggle?.click();
  });
  await expect(w.locator('group-peers-status')).toHaveCount(0, { timeout: 10_000 });
}

/** Open the group's Settings dialog from group-home. */
export async function openGroupSettings(w: Page) {
  // Dispatched rather than clicked: a toast from the last install can sit over
  // the button and swallow pointer events.
  await w.locator('group-home').getByRole('button', { name: 'Settings' }).dispatchEvent('click');
  await expect(w.locator('#group-settings-dialog sl-dialog[open]')).toBeVisible({
    timeout: 15_000,
  });
}
