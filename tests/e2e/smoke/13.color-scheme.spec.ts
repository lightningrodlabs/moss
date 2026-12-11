import { test, expect, launchMoss, closeMoss } from '../fixtures/moss';
import { startFreshIfLegacyImport, waitForBoot } from '../helpers/bootToReady';
import { createGroupFromMainDashboard, enterSpaceIfPrompted } from '../helpers/groups';
import { installToolFromLibrary, openToolInGroup, waitForAppletHandshake } from '../helpers/tools';
import { openSettings, openAppearanceTab } from '../helpers/settings';
import { FIXTURE_TOOL_INSTALL_OPTIONS, FIXTURE_TOOL_TITLE } from '../fixtures/toolCuration';

/**
 * Smoke #13 — the color scheme setting reaches Moss and an open Tool.
 *
 * why: the scheme travels three ways (the head script, the setting, the UI
 * hint broadcast to Tool iframes). A break in any of them leaves Moss or a
 * Tool in the wrong scheme with no error.
 */
const GROUP_NAME = 'Color Scheme Smoke';
const MOSS_ATTRIBUTE = 'data-moss-color-scheme';
const TOOL_ATTRIBUTE = 'data-weave-color-scheme';

test('the color scheme setting reaches Moss and an open Tool', async ({
  toolCurationServer,
  bootstrapSrv,
}) => {
  test.setTimeout(360_000);

  const moss = await launchMoss({
    profileName: `pw-color-scheme-${Date.now()}`,
    toolCurationUrl: toolCurationServer.curationUrl,
    bootstrap: bootstrapSrv,
  });
  const page = moss.mainWindow;
  const mossScheme = () => page.locator('html').getAttribute(MOSS_ATTRIBUTE);

  try {
    await waitForBoot(page, 90_000);
    await startFreshIfLegacyImport(page);
    // The default is light, whatever the system scheme is.
    await page.emulateMedia({ colorScheme: 'dark' });
    expect(await mossScheme()).toBe('light');

    await createGroupFromMainDashboard(page, { name: GROUP_NAME });
    await enterSpaceIfPrompted(page, 'agent-one');
    await installToolFromLibrary(page, {
      toolName: FIXTURE_TOOL_TITLE,
      groupName: GROUP_NAME,
      installOptions: FIXTURE_TOOL_INSTALL_OPTIONS,
    });
    const frame = await openToolInGroup(page, FIXTURE_TOOL_TITLE);
    await waitForAppletHandshake(frame, 60_000);
    const toolRoot = frame.locator('html');
    await expect(toolRoot).toHaveAttribute(TOOL_ATTRIBUTE, 'light');

    await openSettings(page);
    await openAppearanceTab(page);
    const choice = (name: string) =>
      page.locator('moss-appearance-settings').getByRole('button', { name, exact: true });

    await choice('Dark').click();
    await expect(choice('Dark')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(mossScheme).toBe('dark');
    await expect(toolRoot).toHaveAttribute(TOOL_ATTRIBUTE, 'dark');

    // System follows the system scheme, here and in the Tool.
    await choice('System').click();
    await expect.poll(mossScheme).toBe('dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect.poll(mossScheme).toBe('light');
    await expect(toolRoot).toHaveAttribute(TOOL_ATTRIBUTE, 'light');

    // The choice survives a reload, and the head script applies it.
    await choice('Dark').click();
    await page.reload();
    await expect.poll(mossScheme).toBe('dark');
  } finally {
    await closeMoss(moss);
  }
});
