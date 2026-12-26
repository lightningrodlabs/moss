import crypto from 'node:crypto';
import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, launchMoss, closeMoss, type LaunchedMoss } from '../fixtures/moss';
import { FIXTURE_TOOL_INSTALL_OPTIONS, FIXTURE_TOOL_TITLE } from '../fixtures/toolCuration';
import { startFreshIfLegacyImport, waitForBoot } from '../helpers/bootToReady';
import {
  createGroupFromMainDashboard,
  enterSpace,
  getCurrentGroupInviteLink,
  joinGroupByInviteLink,
} from '../helpers/groups';
import { expectPeerCount, installToolFromLibrary } from '../helpers/tools';

/**
 * Slow #10 — The Hearth between two agents.
 *
 * why: messages, images and files travel as remote signals, and each reload or
 * added Tool replaces the stores that receive them. Only two running Moss
 * instances exercise that together with the history that bridges a reload.
 */
const GROUP_NAME = 'Hearth Check';
const NETWORK_TIMEOUT = 120_000;

const messages = (page: Page, text: string) =>
  page.locator('foyer-stream .msg-content').filter({ hasText: text });
const images = (page: Page) => page.locator('foyer-stream .image-button img');
const offer = (page: Page, name: string) => page.locator('foyer-file-offer', { hasText: name });

async function type(page: Page, text: string) {
  const input = page.locator('#msg-input textarea').first();
  await input.click();
  await input.pressSequentially(text);
}

async function say(page: Page, text: string) {
  await type(page, text);
  await page.keyboard.press('Enter');
}

async function openHearth(page: Page) {
  await page.locator('groups-sidebar group-sidebar-button').first().click();
  await expect(page.locator('#msg-input')).toBeVisible({ timeout: 60_000 });
}

async function pasteImage({ app, mainWindow }: LaunchedMoss) {
  await app.evaluate(async ({ clipboard, nativeImage, ClipboardItem }) => {
    const [width, height] = [3000, 2000];
    const pixels = Buffer.alloc(width * height * 4, 200);
    const png = nativeImage.createFromBitmap(pixels, { width, height }).toPNG();
    await clipboard.write([
      new ClipboardItem({ 'image/png': new Blob([new Uint8Array(png)], { type: 'image/png' }) }),
    ]);
  });
  await mainWindow.locator('#msg-input textarea').first().click();
  await mainWindow.keyboard.press('Control+V');
  await expect(mainWindow.locator('foyer-input .attachment img')).toBeVisible();
  await mainWindow.keyboard.press('Enter');
}

async function offerFile(page: Page, name: string, buffer: Buffer) {
  await page.locator('foyer-attach-menu .menu-button').click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('foyer-attach-menu sl-menu-item[value=file]').click(),
  ]);
  await chooser.setFiles({ name, mimeType: 'application/octet-stream', buffer });
  await page.locator('#msg-input textarea').first().click();
  await page.keyboard.press('Enter');
}

/**
 * What adding a Tool or joining a group does to the stores that the Hearth uses.
 * With `pressEnter`, the focused element gets the Enter key in the same task, so
 * that the draft is sent before the page can show the new stores.
 */
const replaceGroupStores = (page: Page, pressEnter = false) =>
  page.evaluate((enter) => {
    const app = document.querySelector('moss-app') as unknown as {
      _mossStore: { groupStores: { reload(): Promise<void> } };
    };
    void app._mossStore.groupStores.reload();
    if (!enter) return;
    let focused: Element | null = document.activeElement;
    while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
    focused?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }),
    );
  }, pressEnter);

/** Saves each download to a fixed path, because a test cannot use the save dialog. */
async function saveDownloadsTo({ app }: LaunchedMoss, directory: string) {
  fs.mkdirSync(directory, { recursive: true });
  await app.evaluate(({ BrowserWindow }, dir) => {
    const sessions = new Set(BrowserWindow.getAllWindows().map((w) => w.webContents.session));
    for (const session of sessions) {
      session.on('will-download', (_event, item) =>
        item.setSavePath(`${dir}/${item.getFilename()}`),
      );
    }
  }, directory);
}

test('messages, images and files reach the other agent and survive reloads', async ({
  bootstrapSrv,
  toolCurationServer,
}, testInfo) => {
  test.setTimeout(900_000);
  const launch = (name: string) =>
    launchMoss({
      profileName: `pw-hearth-${name}-${Date.now()}`,
      bootstrap: bootstrapSrv,
      toolCurationUrl: toolCurationServer.curationUrl,
    });

  const alice = await launch('alice');
  try {
    const A = alice.mainWindow;
    await waitForBoot(A, 90_000);
    await startFreshIfLegacyImport(A);
    await createGroupFromMainDashboard(A, { name: GROUP_NAME });
    await enterSpace(A, 'alice');
    const inviteLink = await getCurrentGroupInviteLink(A);
    // why: see slow #9 — agent 1 has to be registered with the bootstrap first.
    await new Promise((r) => setTimeout(r, 10_000));

    const bob = await launch('bob');
    try {
      const B = bob.mainWindow;
      await waitForBoot(B, 120_000);
      await startFreshIfLegacyImport(B);
      await joinGroupByInviteLink(B, inviteLink);
      await enterSpace(B, 'bob');
      await expectPeerCount(A, 2, 480_000);
      await expectPeerCount(B, 2, 240_000);

      await test.step('a message sent during a reload arrives, without a cut', async () => {
        await say(A, 'before the reload');
        await expect(messages(B, 'before the reload')).toHaveCount(1, { timeout: NETWORK_TIMEOUT });
        const reload = A.reload();
        await say(B, 'during the reload');
        await reload;
        await waitForBoot(A, 120_000);
        await openHearth(A);
        await expect(messages(A, 'before the reload')).toHaveCount(1);
        await expect(messages(A, 'during the reload')).toHaveCount(1, { timeout: NETWORK_TIMEOUT });
        await expect(A.locator('foyer-stream')).not.toContainText('You were away');
      });

      await test.step('Enter picks the mentioned member, then sends', async () => {
        await type(B, 'hey @al');
        await expect(B.locator('foyer-input .mention-option')).toHaveCount(1);
        await B.keyboard.press('Enter');
        await expect(messages(B, 'hey')).toHaveCount(0);
        await B.keyboard.press('Enter');
        await expect(messages(A, 'hey @alice')).toHaveCount(1, { timeout: NETWORK_TIMEOUT });
      });

      await test.step('a message sent while the group store is replaced is kept', async () => {
        await type(A, 'during the replacement');
        await replaceGroupStores(A, true);
        await expect(messages(B, 'during the replacement')).toHaveCount(1, {
          timeout: NETWORK_TIMEOUT,
        });
        await A.reload();
        await waitForBoot(A, 120_000);
        await openHearth(A);
        await expect(messages(A, 'during the replacement')).toHaveCount(1);
      });

      await test.step('a pasted image is scaled, and stays after an immediate reload', async () => {
        await pasteImage(bob);
        await expect(images(A)).toHaveCount(1, { timeout: NETWORK_TIMEOUT });
        await A.reload();
        await waitForBoot(A, 120_000);
        await openHearth(A);
        await expect(images(A)).toHaveCount(1);
        expect(await images(A).evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1280);
      });

      await test.step('a download goes on while the group store is replaced', async () => {
        await saveDownloadsTo(bob, testInfo.outputPath('downloads'));
        const card = offer(B, 'large');
        await offerFile(A, 'large.bin', crypto.randomBytes(20_000_000));
        const accept = card.getByRole('button', { name: 'Accept' });
        await expect(accept).toBeEnabled({ timeout: NETWORK_TIMEOUT });
        await accept.click();
        await expect(card.locator('progress')).toBeVisible();
        await replaceGroupStores(B);
        await expect(card).toContainText('Received', { timeout: 240_000 });
      });

      await test.step('a file is received intact after the sender adds a Tool', async () => {
        const downloads = testInfo.outputPath('downloads');
        const data = crypto.randomBytes(2_000_000);
        await offerFile(A, 'report.bin', data);
        const card = offer(B, 'report');
        await expect(card).toHaveCount(1, { timeout: NETWORK_TIMEOUT });
        await installToolFromLibrary(A, {
          toolName: FIXTURE_TOOL_TITLE,
          groupName: GROUP_NAME,
          installOptions: FIXTURE_TOOL_INSTALL_OPTIONS,
        });
        const accept = card.getByRole('button', { name: 'Accept' });
        await expect(accept).toBeEnabled({ timeout: NETWORK_TIMEOUT });
        await accept.click();
        await expect(card).toContainText('Received', { timeout: 240_000 });
        const saved = `${downloads}/report.bin`;
        await expect
          .poll(() => fs.existsSync(saved) && fs.readFileSync(saved).equals(data))
          .toBe(true);
      });
    } finally {
      await closeMoss(bob);
    }
  } finally {
    await closeMoss(alice);
  }
});
