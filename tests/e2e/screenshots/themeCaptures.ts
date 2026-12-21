import { expect, type Locator, type Page } from '@playwright/test';
import { CAPTURE_VIEWPORT, DIALOG_SETTLE_MS, themeShot } from '../helpers/screenshots';
import { enterGroup, hideDialog, openGroupSettings } from '../helpers/tourSteps';
import { loudTheme } from '../helpers/themeAuditReport';
import { goHome } from '../helpers/settings';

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

/** At the capture width the tabs of a settings dialog fit on one line. */
export async function expectTabsOnOneLine(w: Page, tabBar: string) {
  const tops = await w
    .locator(tabBar)
    .evaluate((bar) =>
      Array.from(bar.querySelectorAll('.tab')).map((tab) =>
        Math.round(tab.getBoundingClientRect().top),
      ),
    );
  expect(tops.length).toBeGreaterThan(1);
  expect(new Set(tops).size).toBe(1);
}

/** The General tab of the group settings, with the group ID. Expects the settings open. */
export async function captureGroupGeneralSettings(w: Page) {
  await w.locator('group-settings').getByRole('button', { name: 'General', exact: true }).click();
  await w.waitForTimeout(DIALOG_SETTLE_MS);
  await expectTabsOnOneLine(w, 'group-settings .tab-bar');
  await themeShot(w, 'group-general-settings');
}

/**
 * The form that assigns the Steward role, with its date field. Expects the
 * Members tab open. Cancels the form again.
 */
export async function captureAssignSteward(w: Page, nickname: string) {
  const list = w.locator('group-member-list');
  await list
    .locator('.member-block', { hasText: nickname })
    .getByRole('button', { name: 'assign steward role' })
    .click();
  const datePicker = list.locator('sl-input#date-picker');
  await expect(datePicker).toBeVisible({ timeout: 10_000 });
  // A date in the past would let the member lose the role at once.
  const value = await datePicker.evaluate((el) => (el as HTMLInputElement).value);
  expect(new Date(value).getTime()).toBeGreaterThan(Date.now());
  // Chromium draws the calendar popup outside the page, in the color scheme of the field.
  const popupScheme = await datePicker.evaluate(
    (el) => getComputedStyle(el.shadowRoot!.querySelector('input')!).colorScheme,
  );
  const scheme = await w.evaluate(() =>
    document.documentElement.getAttribute('data-moss-color-scheme'),
  );
  expect(popupScheme).toBe(scheme === 'dark' ? 'dark' : 'light');
  await w.waitForTimeout(DIALOG_SETTLE_MS);
  await themeShot(w, 'assign-steward');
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
  await captureContrastWarning(w, picker);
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
 * A theme in which the text has the color of its surface carries a warning
 * mark on its card. Puts the theme in My Themes through the storage that the
 * Library writes, and takes it off again.
 */
async function captureContrastWarning(w: Page, picker: Locator) {
  const theme = loudTheme() as {
    source: string;
    definition: {
      id: string;
      name: string;
      schemes: { light: { color: Record<string, unknown> } };
    };
  };
  theme.definition.id = 'low-contrast';
  theme.definition.name = 'Low contrast';
  theme.definition.schemes.light.color.text = theme.definition.schemes.light.color.surface;
  const setMyThemes = (change: 'add' | 'remove') =>
    w.evaluate(
      ([added, how]) => {
        const stored: { definition: { id: string } }[] = JSON.parse(
          window.localStorage.getItem('moss-my-themes') ?? '[]',
        );
        const others = stored.filter((t) => t.definition.id !== 'low-contrast');
        const next = how === 'add' ? [...others, JSON.parse(added)] : others;
        window.localStorage.setItem('moss-my-themes', JSON.stringify(next));
        window.dispatchEvent(new Event('moss-theme-change'));
      },
      [JSON.stringify(theme), change] as const,
    );
  await setMyThemes('add');
  try {
    const card = picker.getByRole('button', { name: 'Low contrast' });
    await expect(card.locator('.contrast-warning')).toBeVisible();
    await expect(
      picker.getByRole('button', { name: 'Dusk' }).locator('.contrast-warning'),
    ).toHaveCount(0);
    await themeShot(w, 'theme-picker-contrast-warning');
  } finally {
    await setMyThemes('remove');
    await expect(picker.getByRole('button', { name: 'Low contrast' })).toHaveCount(0);
  }
}

/**
 * A member who lacks the theme of the group can add it to My Themes. The
 * steward of the tour has it, so the capture takes it out of My Themes first
 * and puts the stored list back at the end.
 */
async function captureAddGroupTheme(w: Page) {
  const setMyThemes = (value: string | null) =>
    w.evaluate((stored) => {
      if (stored === null) window.localStorage.removeItem('moss-my-themes');
      else window.localStorage.setItem('moss-my-themes', stored);
      window.dispatchEvent(new Event('moss-theme-change'));
    }, value);
  const myThemes = () => w.evaluate(() => window.localStorage.getItem('moss-my-themes'));
  const before = await myThemes();
  const add = w.locator('group-theme-settings').getByRole('button', { name: 'Add to My Themes' });
  await expect(add).toHaveCount(0);
  const others: { definition: { id: string } }[] = JSON.parse(before ?? '[]');
  await setMyThemes(JSON.stringify(others.filter((theme) => theme.definition.id !== 'dusk')));
  try {
    await expect(add).toBeVisible();
    await themeShot(w, 'group-theme-add-to-my-themes');
    await add.click();
    await expect(add).toHaveCount(0);
    const stored: { source: string; definition: { id: string } }[] = JSON.parse(
      (await myThemes()) ?? '[]',
    );
    expect(stored.find((theme) => theme.definition.id === 'dusk')?.source).toMatch(/^group:u/);
  } finally {
    await setMyThemes(before);
  }
}

/**
 * A member selects another theme for the group, for that member only: the
 * group area changes and the default of the group stays. Expects Dusk as the
 * default of the group.
 */
async function captureOwnGroupTheme(w: Page, groupRole: () => Promise<string | null>) {
  const settings = w.locator('group-theme-settings');
  const picker = settings.locator('moss-theme-picker');
  const dusk = await groupRole();
  const stored = () => w.evaluate(() => window.localStorage.getItem('moss-group-theme-choices'));
  await picker.getByRole('button', { name: 'Moss', exact: true }).click();
  try {
    await expect.poll(groupRole).not.toBe(dusk);
    expect(await groupRole()).toBeTruthy();
    expect(await frameColor(w)).toBe(await groupRole());
    expect(JSON.parse((await stored()) ?? '{}')).not.toEqual({});
    // Dusk is still the default, and the steward can replace it with their choice.
    await expect(picker.locator('.mark')).toHaveCount(1);
    await expect(picker.locator('.card', { has: w.locator('.mark') })).toContainText('Dusk');
    await expect(settings.locator('.make-default')).toContainText('Moss');
    await themeShot(w, 'group-theme-own-choice');
  } finally {
    await picker.getByRole('button', { name: 'Group default' }).click();
    await expect.poll(groupRole).toBe(dusk);
    expect(JSON.parse((await stored()) ?? '{}')).toEqual({});
  }
}

/** In a narrow window the tabs of the group settings take a second line and stay in the dialog. */
async function captureNarrowGroupSettings(w: Page) {
  await w.setViewportSize({ ...CAPTURE_VIEWPORT, width: 900 });
  try {
    await w.waitForTimeout(DIALOG_SETTLE_MS);
    const tabs = await w.locator('group-settings .tab-bar').evaluate((bar) => {
      const box = bar.getBoundingClientRect();
      const rects = Array.from(bar.querySelectorAll('.tab')).map((tab) =>
        tab.getBoundingClientRect(),
      );
      return {
        outside: rects.filter((rect) => rect.right > box.right + 1).length,
        lines: new Set(rects.map((rect) => Math.round(rect.top))).size,
        scrolls: bar.scrollWidth > bar.clientWidth,
        bar: Math.round(box.width),
        widths: rects.map((rect) => Math.round(rect.width)),
        view: window.innerWidth,
      };
    });
    console.log('[theme-audit] narrow group settings tabs:', JSON.stringify(tabs));
    expect(tabs.outside).toBe(0);
    expect(tabs.scrolls).toBe(false);
    expect(tabs.lines).toBeGreaterThan(1);
    expect(tabs.lines).toBeLessThan(tabs.widths.length);
    await themeShot(w, 'group-settings-narrow');
  } finally {
    await w.setViewportSize(CAPTURE_VIEWPORT);
    await w.waitForTimeout(DIALOG_SETTLE_MS);
  }
}

/**
 * A group drawn in the theme that its steward made the default. Expects the
 * group settings open, as a steward. Removes the default again.
 */
export async function captureGroupTheme(w: Page) {
  await w.locator('group-settings').getByRole('button', { name: 'Appearance' }).click();
  const settings = w.locator('group-theme-settings');
  const picker = settings.locator('moss-theme-picker');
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
  const ownChoices = () =>
    w.evaluate(() => JSON.parse(window.localStorage.getItem('moss-group-theme-choices') ?? '{}'));
  await picker.scrollIntoViewIfNeeded();
  // The steward sees the group in Dusk first, and then makes Dusk the default.
  await picker.getByRole('button', { name: 'Dusk' }).click();
  await expect.poll(groupRole, { timeout: 30_000 }).toBeTruthy();
  await expect(picker.locator('.mark')).toHaveCount(0);
  await settings.locator('.make-default').click();
  try {
    await expect(picker.locator('.mark')).toHaveCount(1, { timeout: 30_000 });
    await expect.poll(ownChoices).toEqual({});
    await expect.poll(groupRole, { timeout: 30_000 }).toBeTruthy();
    // The frame around the group area and the border of its icon join the area.
    expect(await frameColor(w)).toBe(await groupRole());
    await themeShot(w, 'group-theme-dusk');
    await captureAddGroupTheme(w);
    await captureOwnGroupTheme(w, groupRole);
    await captureNarrowGroupSettings(w);
  } finally {
    await settings.locator('.remove-default').click();
    await expect.poll(groupRole, { timeout: 30_000 }).toBe('');
    await expect.poll(() => frameColor(w)).toBe('');
  }
}

/**
 * The theme editor on the clone of Dusk. A change of a color shows on the
 * Moss window at once, as a draft that is not stored, and is gone after the
 * editor closes. Expects the My Themes area with the clone in view.
 */
async function captureThemeEditor(w: Page, mine: Locator) {
  const editor = w.locator('moss-theme-editor');
  const stored = () =>
    w.evaluate(() => [
      window.localStorage.getItem('moss-theme-colors'),
      window.localStorage.getItem('moss-my-themes'),
    ]);
  const before = await stored();
  await mine.getByRole('button', { name: 'More actions for Copy of Dusk' }).click();
  await w.getByRole('menuitem', { name: 'Edit', exact: true }).click();
  await expect(editor.getByRole('dialog', { name: 'Edit theme' })).toBeVisible();
  await editor.locator('sl-color-picker[data-role="app-bg"]').evaluate((picker) => {
    (picker as HTMLInputElement).value = '#123456';
    picker.dispatchEvent(new CustomEvent('sl-input', { bubbles: true, composed: true }));
  });
  await expect.poll(() => rootRole(w)).toBe('rgb(18 52 86)');
  expect(await stored()).toEqual(before);
  await expect(editor.getByRole('button', { name: 'Save' })).toBeEnabled();
  await themeShot(w, 'theme-editor-open');
  // The other scheme tab has Moss draw in that scheme, and the stored choice of the user stays.
  const drawnScheme = () =>
    w.evaluate(() => document.documentElement.getAttribute('data-moss-color-scheme'));
  const storedScheme = () => w.evaluate(() => window.localStorage.getItem('moss-color-scheme'));
  const [schemeBefore, storedBefore] = [await drawnScheme(), await storedScheme()];
  const otherTab = editor.locator('button.mode[data-scheme]:not(.selected)');
  const otherScheme = await otherTab.getAttribute('data-scheme');
  await otherTab.click();
  await expect.poll(drawnScheme).toBe(otherScheme);
  expect(await storedScheme()).toBe(storedBefore);
  await editor.locator(`button.mode[data-scheme="${schemeBefore}"]`).click();
  await expect.poll(drawnScheme).toBe(schemeBefore);

  // A role that only Moss uses is automatic until the user sets a color for it.
  const mossRoles = editor.locator('sl-details.moss-roles');
  await mossRoles.evaluate((details) => ((details as HTMLElement & { open: boolean }).open = true));
  await expect(mossRoles.locator('sl-color-picker')).toHaveCount(0);
  await mossRoles.getByRole('button', { name: 'Set a color for panel' }).click();
  await expect(mossRoles.locator('sl-color-picker[data-role="panel"]')).toBeVisible();
  await mossRoles.locator('[data-automatic="panel"]').click();
  await expect(mossRoles.locator('sl-color-picker')).toHaveCount(0);

  // Revert first: a close with changes asks in a native dialog.
  await editor.getByRole('button', { name: 'Revert' }).click();
  await editor.getByRole('button', { name: 'Close' }).click();
  await expect(editor.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => rootRole(w)).toBe('');
  expect(await stored()).toEqual(before);
}

/**
 * Export writes a file that Import reads back as a new theme of the user. The
 * save dialog is native, so the capture takes the file from the link that
 * starts the download.
 */
async function captureThemeFiles(w: Page, themes: Locator, mine: Locator) {
  await w.evaluate(() => {
    const exported: { name: string; text: Promise<string> }[] = [];
    (window as unknown as { __exported: typeof exported }).__exported = exported;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      exported.push({ name: this.download, text: fetch(this.href).then((r) => r.text()) });
    };
  });
  await mine.getByRole('button', { name: 'More actions for Copy of Dusk' }).click();
  await w.getByRole('menuitem', { name: 'Moss theme file' }).click();
  const file = await w.evaluate(async () => {
    const [first] = (window as unknown as { __exported: { name: string; text: Promise<string> }[] })
      .__exported;
    return first && { name: first.name, text: await first.text };
  });
  expect(file?.name).toBe('copy-of-dusk.moss-theme.json');
  const exported = JSON.parse(file?.text ?? '{}');
  expect(exported.name).toBe('Copy of Dusk');

  await themes.locator('moss-theme-import input').setInputFiles({
    name: 'Round trip.moss-theme.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...exported, name: 'Round trip' })),
  });
  await expect(mine.getByText('Round trip', { exact: true })).toBeVisible();
  await expect(mine.getByText('Made by you')).toHaveCount(2);
  await themeShot(w, 'library-import-theme');
}

/**
 * A steward shares one of My Themes with the group. The card of the theme
 * then names the group and who shared it, and no second card appears. Stops
 * the sharing again.
 */
async function captureGroupShelf(w: Page, themes: Locator, mine: Locator) {
  const toggleShare = async () => {
    await mine.getByRole('button', { name: 'More actions for Dusk' }).click();
    await w.getByRole('menuitemcheckbox').filter({ visible: true }).first().click();
  };
  const sharedLine = mine.getByText(/^Shared by you in /);
  await toggleShare();
  await expect(sharedLine).toBeVisible({ timeout: 30_000 });
  await expect(themes.getByText('Dusk', { exact: true })).toHaveCount(1);
  await themeShot(w, 'library-group-themes');
  await toggleShare();
  await expect(sharedLine).toHaveCount(0, { timeout: 30_000 });
}

/**
 * The Themes section of the Library, after Dusk was added to My Themes. The
 * later theme captures select Dusk, so this one must run before them. Goes
 * back to the group.
 */
export async function captureLibraryThemes(w: Page) {
  await goHome(w);
  await w.getByRole('button', { name: 'Library', exact: true }).click();
  const library = w.locator('tool-library');
  await library.getByRole('button', { name: 'Themes', exact: true }).click();
  const themes = library.locator('moss-library-themes');
  // One list holds every theme. The captures name it by what they do with it.
  const offered = themes.locator('#themes');
  const mine = offered;
  await expect(themes.getByText('In My Themes')).toHaveCount(1);
  await offered.getByRole('button', { name: 'Add Dusk to My Themes' }).click();
  // A theme shows once: after the add, the same card carries the badge and the Remove button.
  await expect(mine.getByRole('button', { name: 'Remove Dusk from My Themes' })).toBeVisible();
  await expect(themes.getByText('Dusk', { exact: true })).toHaveCount(1);
  await expect(themes.getByText('In My Themes')).toHaveCount(2);
  // The curator of a theme is a link to the curator's website, as in the details of a Tool.
  await expect(offered.getByRole('link').first()).toHaveAttribute('href', /^https?:\/\//);
  await themeShot(w, 'library-themes');
  await captureGroupShelf(w, themes, mine);

  // A clone is a theme of the user, in My Themes. Removing one asks in a native
  // dialog, so the capture takes it off through the storage that the button writes.
  await mine.getByRole('button', { name: 'More actions for Dusk' }).click();
  await w.getByRole('menuitem', { name: 'Clone', exact: true }).click();
  try {
    await expect(mine.getByText('Copy of Dusk', { exact: true })).toBeVisible();
    await expect(mine.getByText('Made by you')).toBeVisible();
    await themeShot(w, 'library-my-themes-clone');
    await captureThemeEditor(w, mine);
    await captureThemeFiles(w, themes, mine);
  } finally {
    await w.evaluate(() => {
      const stored: { source: string }[] = JSON.parse(
        window.localStorage.getItem('moss-my-themes') ?? '[]',
      );
      window.localStorage.setItem(
        'moss-my-themes',
        JSON.stringify(stored.filter((theme) => theme.source !== 'moss:mine')),
      );
      window.dispatchEvent(new Event('moss-theme-change'));
    });
    await expect(mine.getByText('Copy of Dusk', { exact: true })).toHaveCount(0);
  }
  await library.getByRole('button', { name: 'Tools', exact: true }).click();
  await enterGroup(w);
}
