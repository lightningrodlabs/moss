import { test, expect } from '../fixtures/moss';
import { startFreshIfLegacyImport, waitForBoot } from '../helpers/bootToReady';
import { createGroupFromMainDashboard, enterSpaceIfPrompted } from '../helpers/groups';
import { openAppearanceTab } from '../helpers/settings';

/**
 * Smoke #15 — the sidebar context menus.
 *
 * why: the My Moss menu opens the Library, Services and Settings without
 * leaving the current group. A menu item that sets no text color falls
 * back to the browser's black, which cannot be read on the dark scheme.
 */
const GROUP_NAME = 'Context Menu Smoke';

test('the sidebar context menus work and are readable in the dark scheme', async ({ moss }) => {
  test.setTimeout(180_000);
  const page = moss.mainWindow;
  await waitForBoot(page, 90_000);
  await startFreshIfLegacyImport(page);
  await createGroupFromMainDashboard(page, { name: GROUP_NAME });
  await enterSpaceIfPrompted(page, 'agent-one');

  const menuItem = (name: string) => page.getByRole('menuitem', { name, exact: true });
  const openHomeMenu = () =>
    page.getByRole('button', { name: /^My Moss/ }).click({ button: 'right' });

  // My Moss looks like the buttons below it, both at rest and under the pointer.
  const expectSameButtonBackgrounds = async () => {
    const background = async (name: RegExp, hovered: boolean) => {
      const button = page.getByRole('button', { name });
      if (hovered) await button.hover();
      else await page.mouse.move(640, 500);
      return button.evaluate((el) => getComputedStyle(el).backgroundColor);
    };
    const backgrounds = async (hovered: boolean) => {
      const found: string[] = [];
      for (const name of [/^My Moss/, /^Search$/, /^Pocket$/]) {
        found.push(await background(name, hovered));
      }
      expect(new Set(found).size).toBe(1);
      return found[0];
    };
    expect(await backgrounds(true)).not.toBe(await backgrounds(false));
  };
  await page.getByRole('button', { name: /^My Moss/ }).click();
  await expectSameButtonBackgrounds();

  await openHomeMenu();
  await menuItem('Settings').click();
  await openAppearanceTab(page);
  await page
    .locator('moss-appearance-settings')
    .getByRole('button', { name: 'Dark', exact: true })
    .click();
  await expect(page.locator('html')).toHaveAttribute('data-moss-color-scheme', 'dark');
  await page.locator('#settings-dialog .moss-dialog-close-button').click();
  await expect(page.locator('moss-settings')).toBeHidden();
  await expectSameButtonBackgrounds();

  await page.locator('groups-sidebar group-sidebar-button').first().click({ button: 'right' });
  const groupItem = page.locator('groups-sidebar').getByRole('menuitem', { name: 'Settings' });
  await expect(groupItem).toBeVisible();
  const colors = await groupItem.evaluate((el) => {
    const probe = document.createElement('div');
    probe.style.color = 'var(--moss-color-text)';
    document.body.append(probe);
    const expected = getComputedStyle(probe).color;
    probe.remove();
    return { actual: getComputedStyle(el).color, expected };
  });
  expect(colors.actual).toBe(colors.expected);
  // Opening the My Moss menu closes the group menu.
  await openHomeMenu();
  await expect(page.getByRole('menu')).toHaveCount(1);
  await expect(page.locator('#home-context-menu .icon')).toHaveCount(3);

  await page.keyboard.press('ArrowDown');
  await expect(menuItem('Library')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(menuItem('Settings')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menuitem')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^My Moss/ })).toBeFocused();

  // A click that no ancestor gets to see still closes the menu.
  await openHomeMenu();
  await expect(menuItem('Library')).toBeVisible();
  await page.evaluate(() => {
    const target = document.createElement('div');
    target.addEventListener('click', (e) => e.stopPropagation());
    document.body.append(target);
    target.click();
    target.remove();
  });
  await expect(page.getByRole('menuitem')).toHaveCount(0);

  await openHomeMenu();
  await menuItem('Services').click();
  await expect(page.locator('moss-services-panel')).toBeVisible();
  // The panel's own dialogs also have close buttons.
  await page.locator('#services-dialog .moss-dialog-close-button').first().click();
  await expect(page.locator('moss-services-panel')).toBeHidden();

  await openHomeMenu();
  await menuItem('Library').click();
  await expect(page.locator('tool-library')).toBeVisible();
});
