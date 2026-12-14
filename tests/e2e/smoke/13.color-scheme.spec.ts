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

    // A window that loads from file:// gets the choice from the main process.
    await choice('Dark').click();
    await expect.poll(mossScheme).toBe('dark');
    const opened = moss.app.waitForEvent('window', { timeout: 15_000 });
    await moss.app.evaluate(({ Menu }) => {
      const items = (Menu.getApplicationMenu()?.items ?? []).flatMap((m) => m.submenu?.items ?? []);
      items.find((i) => i.label === 'About Moss')?.click();
    });
    const about = await opened;
    await about.waitForLoadState('domcontentloaded');
    expect(await about.locator('html').getAttribute(MOSS_ATTRIBUTE)).toBe('dark');
    await about.close();

    // After a reload, the head script applies the choice before the body exists.
    await page.addInitScript((attribute) => {
      const log: { value: string | null; body: boolean }[] = [];
      (window as unknown as { __schemeLog: typeof log }).__schemeLog = log;
      new MutationObserver(
        () =>
          log.push({
            value: document.documentElement.getAttribute(attribute),
            body: document.body !== null,
          }),
        // The <html> element does not exist yet when this script runs.
      ).observe(document, { subtree: true, attributes: true, attributeFilter: [attribute] });
    }, MOSS_ATTRIBUTE);
    await page.reload();
    await expect.poll(mossScheme).toBe('dark');
    const log = await page.evaluate(
      () => (window as unknown as { __schemeLog: { value: string; body: boolean }[] }).__schemeLog,
    );
    expect(log[0]).toEqual({ value: 'dark', body: false });
  } finally {
    await closeMoss(moss);
  }
});
