import { expect, type Locator, type Page } from '@playwright/test';
import { DIALOG_SETTLE_MS, themeShot } from '../helpers/screenshots';
import { enterGroup, hideDialog, openGroupSettings } from '../helpers/tourSteps';

/**
 * Capture points that only the theme audit needs: screens and states that
 * the user guide does not show, but that went wrong in a color scheme once.
 * Each one keeps that screen in every later audit run. They lean on the
 * private shapes of Moss components, like the rest of the tour.
 */

/** moss-app's MossAppState values (a numeric enum in moss-app.ts). */
const MOSS_APP_STATE = { Loading: 0, Running: 9 } as const;

/** Rest the pointer on an element and let its hover transition end. */
async function hover(target: Locator) {
  await target.hover();
  await target.page().waitForTimeout(DIALOG_SETTLE_MS);
}

/**
 * The launch screen with its background picture. Moss shows it only while it
 * starts, so the capture puts moss-app back into the Loading state for a
 * moment. Run it on a fresh agent with no group yet.
 */
export async function captureLaunchScreen(w: Page) {
  const setState = (state: number) =>
    w.locator('moss-app').evaluate(async (node, state) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const el = node as any;
      el.state = state;
      await el.updateComplete;
    }, state);
  try {
    await setState(MOSS_APP_STATE.Loading);
    await expect(w.locator('moss-app .launch-bg')).toBeVisible({ timeout: 10_000 });
    await w.waitForTimeout(DIALOG_SETTLE_MS);
    await themeShot(w, 'launch-screen');
  } finally {
    await setState(MOSS_APP_STATE.Running);
    await expect(w.locator('main-dashboard')).toBeVisible({ timeout: 30_000 });
  }
}

/** The install dialog of the Tool Library, with its notes and form. Expects it open. */
export async function captureInstallDialog(w: Page) {
  await w.waitForTimeout(DIALOG_SETTLE_MS);
  await themeShot(w, 'install-tool-dialog');
}

/** Sources: the curation lists of the Library, with their links. */
export async function captureToolSources(w: Page) {
  await w.locator('tool-library').getByRole('button', { name: 'Sources', exact: true }).click();
  await expect(w.locator('#curation-dialog sl-dialog[open]')).toBeVisible({ timeout: 10_000 });
  await expect(w.locator('curation-list-manager')).toBeVisible({ timeout: 10_000 });
  await w.waitForTimeout(DIALOG_SETTLE_MS);
  await themeShot(w, 'tool-sources');
  await hideDialog(w, 'curation-dialog');
}

/** The General tab of the group settings, with the group ID. Expects the settings open. */
export async function captureGroupGeneralSettings(w: Page) {
  await w.locator('group-settings').getByRole('button', { name: 'General', exact: true }).click();
  await w.waitForTimeout(DIALOG_SETTLE_MS);
  await themeShot(w, 'group-general-settings');
}

/**
 * The form that assigns the Steward role, and its open date picker, which
 * Vaadin draws in the document body. Expects the Members tab open. Cancels
 * the form again.
 */
export async function captureAssignSteward(w: Page, nickname: string) {
  const list = w.locator('group-member-list');
  await list
    .locator('.member-block', { hasText: nickname })
    .getByRole('button', { name: 'assign steward role' })
    .click();
  await expect(list.locator('vaadin-date-time-picker')).toBeVisible({ timeout: 10_000 });
  await w.waitForTimeout(DIALOG_SETTLE_MS);
  await themeShot(w, 'assign-steward');

  const datePicker = list.locator('vaadin-date-picker');
  await datePicker.locator('input').click();
  await expect(w.locator('vaadin-date-picker-overlay[opened]')).toBeVisible({ timeout: 10_000 });
  await w.waitForTimeout(DIALOG_SETTLE_MS);
  await themeShot(w, 'assign-steward-date-picker');
  // Closed through the picker, because Escape would also close the settings dialog.
  await datePicker.evaluate((el) => (el as unknown as { close(): void }).close());
  await expect(w.locator('vaadin-date-picker-overlay[opened]')).toHaveCount(0, {
    timeout: 10_000,
  });
  await list.getByRole('button', { name: 'Cancel', exact: true }).click();
}

/**
 * A Tool card of the Group Tools tab with its Advanced settings open, and the
 * pointer on the next card, so the shot holds the hover color too. Expects
 * the Group Tools tab open.
 */
export async function captureToolAdvancedSettings(w: Page) {
  const cards = w.locator('group-settings applet-settings-card');
  await expect(cards.first()).toBeVisible({ timeout: 10_000 });
  await cards.first().locator('.title-bar').click();
  await cards.first().getByText('Advanced settings', { exact: true }).click();
  await expect(cards.first().locator('.meta-settings')).toBeVisible({ timeout: 10_000 });
  await hover(cards.nth(1).locator('.title-bar'));
  await themeShot(w, 'group-tool-advanced-settings');
  await cards.first().locator('.title-bar').click();
}

/**
 * The To Activate tab of a member who has not activated the Tools that
 * another member installed, with the pointer on one of them.
 */
export async function captureToolsToActivate(w: Page) {
  await enterGroup(w);
  await openGroupSettings(w);
  await w.locator('group-settings').getByRole('button', { name: 'Group Tools' }).click();
  await w
    .locator('tools-settings')
    .getByRole('button', { name: /To Activate/ })
    .click();
  const inactive = w.locator('inactive-tools');
  await expect(inactive.getByText('Vines').first()).toBeVisible({ timeout: 120_000 });
  await hover(inactive.getByText('Vines').first());
  await themeShot(w, 'group-tools-to-activate');
  await hideDialog(w, 'group-settings-dialog');
}

/** The group's My Profile dialog, opened from the own row in the peers panel. */
export async function captureGroupMyProfile(w: Page, nickname: string) {
  await w.locator('group-peers-status .profile', { hasText: nickname }).first().click();
  await expect(w.locator('#my-profile-dialog sl-dialog[open]')).toBeVisible({ timeout: 10_000 });
  await w.mouse.move(640, 790);
  await w.waitForTimeout(DIALOG_SETTLE_MS);
  await themeShot(w, 'group-my-profile-dialog');
  await hideDialog(w, 'my-profile-dialog');
}

/** The pointer on the peers button of the group sidebar. Expects the peers panel closed. */
export async function capturePeersButtonHover(w: Page) {
  await hover(
    w
      .locator('group-area-sidebar button.btn')
      .filter({ hasText: /online|\d+\s*\/\s*\d+/i })
      .first(),
  );
  await themeShot(w, 'group-peers-button-hover');
  await w.mouse.move(640, 790);
}

/**
 * The selected Tool in the group sidebar, with the pointer on another Tool,
 * so that the selected and the hover colors are side by side. Expects a Tool
 * to be selected.
 */
export async function captureSelectedToolHover(w: Page) {
  const buttons = w.locator('group-area-sidebar applet-sidebar-button');
  await expect(buttons.locator('.selected')).toHaveCount(1, { timeout: 10_000 });
  const other = buttons.filter({ hasNot: w.locator('.selected') }).first();
  await hover(other);
  await themeShot(w, 'group-tool-selected-hover');
  await w.mouse.move(640, 790);
}

/** Create New Asset: the creatable palette of the group, with the pointer on its first card. */
export async function captureCreatablePalette(w: Page) {
  await enterGroup(w);
  await w.locator('main-dashboard .create-asset-btn').click();
  await expect(w.locator('#creatable-dialog sl-dialog[open]')).toBeVisible({ timeout: 10_000 });
  const item = w.locator('creatable-palette .creatable-item').first();
  if ((await item.count()) > 0) await hover(item);
  else await w.waitForTimeout(DIALOG_SETTLE_MS);
  await themeShot(w, 'creatable-palette');
  await w.locator('creatable-palette').evaluate((el) => (el as unknown as { hide(): void }).hide());
  await expect(w.locator('#creatable-dialog sl-dialog[open]')).toHaveCount(0, {
    timeout: 10_000,
  });
}

/**
 * The side panel with the Debugging Panel in it and a second tab, with the
 * pointer on the tab that is not selected.
 */
export async function captureSidePanel(w: Page) {
  const dashboard = w.locator('main-dashboard');
  await dashboard.evaluate(async (node) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const el = node as any;
    await el.openTab({ id: 'theme-audit-second-tab', tab: { type: 'not found' } });
    el.openZomeCallPanel();
    await el.updateComplete;
  });
  await expect(w.locator('debugging-panel')).toBeVisible({ timeout: 15_000 });
  await hover(dashboard.locator('.entry-tab:not(.tab-selected)').first());
  await themeShot(w, 'side-panel-debugging');
  await dashboard.evaluate(async (node) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const el = node as any;
    el._mossStore.setAssetViewerState({ position: 'side', visible: false });
    await el.updateComplete;
  });
  await w.mouse.move(640, 790);
}

/**
 * The panel a joiner sees after Announce Myself, with the announced name.
 * Expects the Scan Local Network tab of the join dialog open. Stops the
 * announcement again.
 */
export async function captureAnnounced(joinDialog: Locator) {
  const pane = joinDialog.locator('local-network-join');
  await pane.getByRole('button', { name: 'Announce Myself' }).click();
  await expect(pane.locator('.panel .name')).toBeVisible({ timeout: 15_000 });
  await joinDialog.page().waitForTimeout(DIALOG_SETTLE_MS);
  await themeShot(joinDialog.page(), 'join-local-network-announced');
  await pane.getByRole('button', { name: 'Stop', exact: true }).click();
}

const frameColor = (w: Page) =>
  w
    .locator('main-dashboard')
    .evaluate((el) => (el as HTMLElement).style.getPropertyValue('--moss-frame-bg'));

const rootRole = (w: Page) =>
  w.evaluate(() => document.documentElement.style.getPropertyValue('--moss-color-app-bg'));

/**
 * Moss drawn in a theme other than its default. Expects Settings > Appearance
 * open. Selects the default theme again.
 */
export async function captureUserTheme(w: Page) {
  const picker = w.locator('moss-appearance-settings moss-theme-picker');
  await picker.getByRole('button', { name: 'Dusk' }).click();
  await expect.poll(() => rootRole(w)).not.toBe('');
  // The colors that each window reads before its first paint are the ones Moss drew.
  const storedAppBg = () =>
    w.evaluate(() => {
      const scheme = document.documentElement.getAttribute('data-moss-color-scheme') ?? '';
      const stored = JSON.parse(window.localStorage.getItem('moss-theme-colors') ?? '{}');
      return (stored[scheme]?.['app-bg'] as string | undefined) ?? '';
    });
  expect(await storedAppBg()).toBe(await rootRole(w));
  await themeShot(w, 'settings-appearance-theme-dusk');
  await picker.getByRole('button', { name: 'Moss', exact: true }).click();
  await expect.poll(() => rootRole(w)).toBe('');
  expect(await storedAppBg()).toBe('');
}

/**
 * A group drawn in the theme its steward selected. Expects the
 * General tab of the group settings open, as a steward. Removes the theme again.
 */
export async function captureGroupTheme(w: Page) {
  const picker = w.locator('group-theme-settings moss-theme-picker');
  // The role property that Moss wrote on the root of the group area that holds the picker.
  const groupRole = () =>
    picker.evaluate((el) => {
      let node: Node | null = el;
      while (node && (node as Element).tagName !== 'GROUP-CONTAINER') {
        node = node.parentNode ?? (node as ShadowRoot).host ?? null;
      }
      const area = (node as Element | null)?.shadowRoot?.querySelector<HTMLElement>(
        'moss-profile-prompt',
      );
      return area?.style.getPropertyValue('--moss-color-app-bg') ?? null;
    });
  await picker.scrollIntoViewIfNeeded();
  await picker.getByRole('button', { name: 'Dusk' }).click();
  try {
    await expect.poll(groupRole, { timeout: 30_000 }).toBeTruthy();
    // The frame around the group area and the border of its icon join the area.
    expect(await frameColor(w)).toBe(await groupRole());
    await themeShot(w, 'group-theme-dusk');
  } finally {
    await picker.getByRole('button', { name: 'No group theme' }).click();
    await expect.poll(groupRole, { timeout: 30_000 }).toBe('');
    await expect.poll(() => frameColor(w)).toBe('');
  }
}

/**
 * The Themes section of the Library, after Dusk was added to My Themes. The
 * later theme captures select Dusk, so this one must run before them. Goes
 * back to the group.
 */
export async function captureLibraryThemes(w: Page) {
  await w.getByRole('button', { name: 'Library', exact: true }).click();
  const library = w.locator('tool-library');
  await library.getByRole('button', { name: 'Themes', exact: true }).click();
  const themes = library.locator('moss-library-themes');
  await themes.getByRole('button', { name: 'Add Dusk to My Themes' }).click();
  await expect(themes.getByRole('button', { name: 'Remove Dusk from My Themes' })).toBeVisible();
  await themeShot(w, 'library-themes');
  await library.getByRole('button', { name: 'Tools', exact: true }).click();
  await enterGroup(w);
}
