import { test, expect, launchMoss, closeMoss } from '../fixtures/moss';
import { startFreshIfLegacyImport, waitForBoot } from '../helpers/bootToReady';
import { createGroupFromMainDashboard, enterSpaceIfPrompted } from '../helpers/groups';

/**
 * Smoke #14 — search and the Pocket are two dialogs, and the select picker has both.
 *
 * why: one element shows all three, by mode. A wrong mode leaves the user with a
 * search dialog that has no field, or a picker that misses a source.
 */
const GROUP_NAME = 'Search And Pocket Smoke';

test('search and the Pocket open as separate dialogs', async ({
  toolCurationServer,
  bootstrapSrv,
}) => {
  test.setTimeout(240_000);

  const moss = await launchMoss({
    profileName: `pw-search-pocket-${Date.now()}`,
    toolCurationUrl: toolCurationServer.curationUrl,
    bootstrap: bootstrapSrv,
  });
  const page = moss.mainWindow;

  try {
    await waitForBoot(page, 90_000);
    await startFreshIfLegacyImport(page);
    await createGroupFromMainDashboard(page, { name: GROUP_NAME });
    await enterSpaceIfPrompted(page, 'agent-one');

    const dialog = page.locator('#pocket sl-dialog');
    const searchField = page.locator('#pocket pocket-search');
    const pocketContent = page.locator('#pocket .pocket-content');
    const hint = page.locator('#pocket .shortcut-hint');
    const navButton = (name: string) =>
      page.locator('main-dashboard').getByRole('button', { name, exact: true });

    // The Search button opens the search field alone.
    await navButton('Search').click();
    await expect(dialog).toHaveAttribute('open', '');
    await expect(searchField).toBeVisible();
    await expect(pocketContent).toHaveCount(0);
    await expect(hint).toContainText('Alt + S');

    // The Pocket shortcut switches the open dialog to the Pocket.
    await page.keyboard.press('Alt+p');
    await expect(pocketContent).toBeVisible();
    await expect(searchField).toHaveCount(0);
    await expect(hint).toContainText('Alt + P');

    // The same shortcut again closes it.
    await page.keyboard.press('Alt+p');
    await expect(dialog).not.toHaveAttribute('open', '');

    // The search shortcut opens the search dialog, with the field focused for typing.
    await page.keyboard.press('Alt+s');
    await expect(searchField).toBeVisible();
    await expect(pocketContent).toHaveCount(0);
    await page.keyboard.type('zz');
    await expect(searchField.locator('sl-input')).toHaveJSProperty('value', 'zz');
    await page.keyboard.press('Alt+s');
    await expect(dialog).not.toHaveAttribute('open', '');

    // The Pocket button opens the Pocket.
    await navButton('Pocket').click();
    await expect(pocketContent).toBeVisible();
    await expect(searchField).toHaveCount(0);
    await page.keyboard.press('Alt+p');
    await expect(dialog).not.toHaveAttribute('open', '');

    // The picker that a Tool asks for has the search field and the Pocket together.
    await page
      .locator('#pocket')
      .evaluate((pocket) => (pocket as unknown as { show(mode: string): void }).show('select'));
    await expect(dialog).toHaveAttribute('open', '');
    await expect(page.locator('#pocket')).toContainText('Select Asset:');
    await expect(searchField).toBeVisible();
    await expect(pocketContent).toBeVisible();
    await expect(hint).toHaveCount(0);
  } finally {
    await closeMoss(moss);
  }
});
