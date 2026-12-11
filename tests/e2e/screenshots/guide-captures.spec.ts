import path from 'node:path';
import type { ElectronApplication, Page } from '@playwright/test';
import { test, expect } from '../fixtures/moss';
import { waitForBoot, startFreshIfLegacyImport } from '../helpers/bootToReady';
import {
  createGroupFromMainDashboard,
  enterSpaceIfPrompted,
  getCurrentGroupInviteLink,
  joinGroupByInviteLink,
} from '../helpers/groups';
import { openToolLibrary, expectPeerCount } from '../helpers/tools';
import { openSettings, openLanguageTab, openAppearanceTab } from '../helpers/settings';
import {
  prepareForCapture,
  shot,
  shotOf,
  shotDialog,
  DIALOG_SETTLE_MS,
  CAPTURE_VIEWPORT,
  pointArrowAt,
  shotRegion,
} from '../helpers/screenshots';
import { finishTour } from '../helpers/tour';

/**
 * Screenshot captures for the Moss user guide — one three-agent flow that
 * produces every shot the guide uses.
 *
 * Flow:
 *   - Agent 1 (Alex) boots, drives the up-front dialog captures, creates
 *     the Book Club group, seeds its dashboard with a Markdown tile, and
 *     emits an invite link.
 *   - Agent 2 (Sam) boots and joins via that link — the join-group-dialog
 *     and local-network shots are taken on the way through.
 *   - Agent 3 (Robin) boots, poses for one shot per joining phase of the
 *     waiting screen (see captureJoinPhases), then joins quietly.
 *   - Agent 1 waits for both peers to show up, then drives the rest of the
 *     captures — peer panel, group settings tabs, Moss settings tabs, tool
 *     library, install five tools (with Emergence disabled first so the
 *     final toast is from Vines), populated group view, Group Tools tab.
 *
 * Why three agents instead of one: every in-group shot then includes the
 * actual member list, the peer counter shows a real "2/2 online," and the
 * Members tab finally has three distinct entries instead of just the
 * creator.
 *
 * Caveat: e2e launches are unpackaged builds, which run in dev mode and
 * skip the production InitialSetup / first-run screens. That one screen
 * still has to be captured by hand against a packaged build.
 */

// Logo for the "Book Club" example so every screenshot shows the same group
// icon instead of whichever default Moss randomly picks. Passed via avatarPath
// to createGroupFromMainDashboard.
const BOOK_CLUB_LOGO = path.resolve(__dirname, 'fixtures', 'book-club-logo.svg');

const GROUP = { name: 'Book Club', avatarPath: BOOK_CLUB_LOGO };
const ALEX = 'Alex';
const SAM = 'Sam';
const ROBIN = 'Robin';

const GROUP_DESCRIPTION =
  'A small reading circle. We pick **one book a month** and meet to talk through it.\n\n' +
  '- Next up: *Parable of the Sower*\n' +
  '- Meetings: every other Thursday';

const TOOLS_TO_INSTALL_AFTER_EMERGENCE = ['Gamez', 'Notebooks', 'KanDo', 'Vines'];

// =============================================================================
// Helpers (capture-specific; lean on private UI shapes)
// =============================================================================

/**
 * Seed the group-home dashboard with a single Markdown tile carrying the
 * group's overview text, then save.
 *
 * The old "+ Add Description" textarea is gone — group home is now a
 * tile-based dashboard (group-dashboard.ts). The steward edit flow is:
 * "Edit group home" (header pencil) → palette appears → add a markdown tile
 * → fill its textarea → Add → Save. We invoke the dashboard's public
 * `requestAddTile('markdown')` rather than dragging a palette chip onto the
 * grid: gridstack's HTML5 drag-in is flaky headless, and the add/append/save
 * path is identical either way. Mirrors tests/e2e/smoke/11.group-dashboard.spec.ts.
 */
async function seedGroupDashboard(w: Page, text: string) {
  await expect(w.locator('group-dashboard')).toBeVisible({ timeout: 60_000 });

  // Enter edit mode via the header pencil. The buttons are icon-only with no
  // accessible name (the label lives on the wrapping sl-tooltip), so locate
  // them through the tooltip's content.
  const editButton = w.locator('group-home sl-tooltip[content="Edit group home"] button');
  const saveButton = w.locator('group-home sl-tooltip[content="Save"] button');
  await editButton.click();
  await expect(saveButton).toBeVisible({ timeout: 10_000 });
  await expect(w.locator('group-dashboard .dash-palette')).toBeVisible({ timeout: 10_000 });

  // ---- dashboard-palette (cropped to the floating palette) ----------------
  // Capture it now, while it's clean (no tile added yet).
  await w.waitForTimeout(DIALOG_SETTLE_MS);
  await shotOf(w.locator('group-dashboard .dash-palette'), 'dashboard-palette');

  // Open the add-tile dialog for a markdown tile.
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
    const dash = findInDeepDom(document, 'group-dashboard') as
      | (Element & { requestAddTile?: (k: string) => void })
      | null;
    if (!dash?.requestAddTile) throw new Error('group-dashboard.requestAddTile not found');
    dash.requestAddTile('markdown');
  });

  // Fill the tile's markdown source. sl-textarea's label lives in shadow DOM,
  // so target the inner native <textarea> (Playwright pierces shadow roots for
  // CSS locators).
  const addPanel = w.locator('.add-tile-panel');
  await expect(addPanel).toBeVisible({ timeout: 10_000 });
  await addPanel.locator('sl-textarea textarea').fill(text);

  // Click the panel's Add button via a deep-DOM walk — Playwright's retry-click
  // is unstable against this overlay during the grid re-render.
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
    const panel = findInDeepDom(document, '.add-tile-panel');
    if (!panel) throw new Error('.add-tile-panel not found in deep DOM');
    const btn = panel.querySelector('button.moss-button') as HTMLButtonElement | null;
    if (!btn) throw new Error('Add button not found in .add-tile-panel');
    btn.click();
  });
  await expect(addPanel).toBeHidden({ timeout: 10_000 });

  // Make the tile span the full width and fill the available height, so the
  // group home reads as a real description banner rather than a small box.
  // Width is a gridstack resize (the next save reads w/h back out of the
  // grid); height is the per-tile "fill height" toggle (the same control the
  // tile header's expand button drives). Both lean on group-dashboard's own
  // runtime shape — esbuild's minify doesn't rename class members.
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
    const dash = findInDeepDom(document, 'group-dashboard') as
      | (Element & {
          _draftTiles?: Array<{ id: string; fillHeight?: boolean }>;
          _grid?: {
            update(el: Element, opts: { x?: number; w?: number }): void;
            engine?: { nodes?: Array<{ id?: string | number; el?: Element }> };
          };
          _toggleTileFillHeight?: (id: string) => void;
        })
      | null;
    const tiles = dash?._draftTiles ?? [];
    if (!dash || tiles.length === 0) throw new Error('no draft tile to size');
    const id = String(tiles[0].id);

    // Full width (12-column grid).
    const node =
      dash._grid?.engine?.nodes?.find((n) => String(n.id) === id) ?? dash._grid?.engine?.nodes?.[0];
    if (dash._grid && node?.el) dash._grid.update(node.el, { x: 0, w: 12 });

    // Fill remaining height (toggle on if not already).
    if (!tiles[0].fillHeight && typeof dash._toggleTileFillHeight === 'function') {
      dash._toggleTileFillHeight(id);
    }
  });
  // Let the resize + fill re-render settle before saving.
  await w.waitForTimeout(400);

  // Save the dashboard; edit mode exits (header swaps Save back to the pencil).
  await saveButton.click();
  await expect(editButton).toBeVisible({ timeout: 30_000 });
  await expect(w.locator('group-dashboard .grid-stack-item')).toHaveCount(1, {
    timeout: 15_000,
  });
}

/**
 * Open a tool's details dialog by clicking its card title in the library.
 * Scoped to installable-tools .tool-title so it never matches the
 * library's filter <select> options (which carry the same tool-name text).
 * The @click handler lives on the .tool card; clicking the title bubbles up.
 */
async function openToolCard(w: Page, toolName: string) {
  await w.locator('installable-tools .tool-title', { hasText: toolName }).first().click();
}

/**
 * Drive a single install end-to-end with a defensive Custom Name fill.
 * install-tool-dialog's sl-input uses .defaultValue, which only
 * initializes on first mount, so sequential installs in one session can
 * land with an empty name and a disabled submit. Detect-and-fill before
 * clicking submit.
 */
async function installTool(w: Page, toolName: string, groupName: string) {
  await openToolLibrary(w);
  // Click the tool card's title inside installable-tools. why: the
  // redesigned library has a filter <select> whose <option> text matches tool
  // names, so a page-wide getByText(toolName) can resolve to a hidden option
  // and never become clickable. Scoping to the card title avoids that.
  await openToolCard(w, toolName);
  await expect(w.locator('library-tool-details')).toBeVisible({ timeout: 15_000 });
  const groupSelect = w.locator('library-tool-details select-group').first();
  await groupSelect.locator('button.install-button').click();
  await groupSelect.locator(`sl-menu-item:has-text("${groupName}")`).first().click();

  const installDialog = w.locator('install-tool-dialog');
  await expect(installDialog.locator('sl-dialog[open]')).toBeVisible({ timeout: 15_000 });
  await installDialog.locator('#custom-name-field').evaluate((el, name) => {
    const sl = el as HTMLElement & { value: string };
    if (!sl.value || sl.value.trim() === '') {
      sl.value = name as string;
      sl.dispatchEvent(new Event('sl-input', { bubbles: true, composed: true }));
      sl.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    }
  }, toolName);
  await installDialog.getByRole('button', { name: /add to group/i }).click();
  await expect(installDialog.locator('sl-dialog[open]')).toHaveCount(0, {
    timeout: 180_000,
  });
}

/**
 * Set a per-group profile on the "Enter the space" screen, resilient against
 * the join-time race where Moss briefly double-mounts moss-create-profile.
 *
 * Drives the existing enterSpaceIfPrompted helper for the actual click/save
 * path (which has been working reliably in single-agent flows), but if its
 * internal "wait for moss-create-profile count to drop to 0" stalls on the
 * race, we fall back to a real-world success check: the group-home Settings
 * button — visible to every member regardless of role — becoming present.
 */
async function setProfile(w: Page, nickname: string) {
  // group-home Settings button is visible to every member regardless of role,
  // so its presence is a reliable "profile went through" signal.
  const settings = w.locator('group-home').getByRole('button', { name: 'Settings' });

  let lastErr: unknown;
  for (let attempt = 1; attempt <= 2; attempt++) {
    // Wait out the transient double-mount before driving the form, so
    // enterSpaceIfPrompted fills the live moss-create-profile, not a stale one.
    await waitForStableProfileMount(w).catch(() => undefined);
    try {
      await enterSpaceIfPrompted(w, nickname);
      return;
    } catch (helperErr) {
      lastErr = helperErr;
      // The helper's unmount-wait can hang under the join race even when the
      // profile actually went through. If group-home is up, we're done.
      try {
        await expect(settings).toBeVisible({ timeout: 10_000 });
        return;
      } catch {
        // Otherwise let the DOM settle and try once more.
        await w.waitForTimeout(1500);
      }
    }
  }

  // Save a debug screenshot of whatever state the agent is stuck in (e.g. a
  // profile-create error). Lands in /tmp alongside Playwright's trace.
  await w
    .screenshot({ path: `/tmp/setProfile-fail-${nickname}-${Date.now()}.png`, fullPage: false })
    .catch(() => undefined);
  throw lastErr;
}

/**
 * Wait for moss-create-profile to settle to exactly one mounted instance.
 * The first-entry view can briefly double-mount it while re-rendering; driving
 * the form during that window targets the wrong instance and the success wait
 * (count → 0) then never fires.
 */
async function waitForStableProfileMount(w: Page) {
  await expect(w.locator('moss-create-profile')).toHaveCount(1, { timeout: 30_000 });
  let last = -1;
  let stable = 0;
  for (let i = 0; i < 25 && stable < 3; i++) {
    const c = await w.locator('moss-create-profile').count();
    stable = c === 1 && c === last ? stable + 1 : 0;
    last = c;
    await w.waitForTimeout(200);
  }
}

/** Click into the group's icon in the sidebar; assert group-home is showing. */
async function enterGroup(w: Page) {
  await w.locator('groups-sidebar group-sidebar-button').first().click();
  await expect(w.locator('group-home')).toBeVisible({ timeout: 15_000 });
}

/** Reliable close for a moss-dialog: call its `.hide()` method directly. */
async function hideDialog(w: Page, dialogId: string) {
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
async function collapsePeersPanel(w: Page) {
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
async function openGroupSettings(w: Page) {
  // Dispatched rather than clicked: a toast from the last install can sit over
  // the button and swallow pointer events.
  await w.locator('group-home').getByRole('button', { name: 'Settings' }).dispatchEvent('click');
  await expect(w.locator('#group-settings-dialog sl-dialog[open]')).toBeVisible({
    timeout: 15_000,
  });
}

/**
 * The phases a joiner sees on the waiting screen (looking-for-peers), in the
 * order Moss walks through them, with the numbers each shot shows.
 * `unreachable` is the side branch taken when every attempt so far failed.
 */
const JOIN_PHASES = [
  { name: 'join-sync-looking', stage: 'no-peers', progress: {} }, // captured as it really is
  { name: 'join-sync-found', stage: 'found', progress: { peersFound: 1, attemptAgoMs: 2000 } },
  {
    name: 'join-sync-unreachable',
    stage: 'unreachable',
    progress: { peersFound: 1, failedAttempts: 3, attemptAgoMs: 4000 },
  },
  {
    name: 'join-sync-connected',
    stage: 'connected',
    detailsOpen: true,
    progress: {
      peersFound: 1,
      peersConnected: 1,
      dataReceived: 42,
      pendingFetches: 3,
      activeRounds: 1,
      attemptAgoMs: 1000,
      receiving: true,
    },
  },
  {
    name: 'join-sync-synced',
    stage: 'synced',
    progress: { peersFound: 1, peersConnected: 1, dataReceived: 57, attemptAgoMs: 1000 },
  },
] as const;

/**
 * Capture what a joiner sees: the profile form, then every phase of the
 * waiting screen.
 *
 * The agent joins a group nobody else is in (the real invite with a fresh
 * network seed), so the screen stays up for as long as the captures need:
 * a joiner who has the group's profile leaves this screen within seconds.
 * The first shot is that screen as it really is, looking for peers. The
 * later phases never happen in an empty group, so the element's metrics
 * subscription is dropped and each phase is put on screen through the state
 * the poller would have written (`_gate`, `_progress`). Leans on
 * looking-for-peers' private shape — esbuild's minify doesn't rename class
 * members. The empty group is left behind in this agent's sidebar; nothing
 * later is captured from its window.
 */
async function captureJoinPhases(w: Page, realInviteLink: string) {
  const emptyGroupLink = realInviteLink.replace(
    /invite\/[^&]+/,
    `invite/${globalThis.crypto.randomUUID()}`,
  );
  if (emptyGroupLink === realInviteLink) throw new Error('unrecognized invite link shape');
  await joinGroupByInviteLink(w, emptyGroupLink);

  // ---- join-set-profile ---------------------------------------------------
  // A joiner is asked for their profile first; the waiting screen only shows
  // once it is saved. A nickname other than the one used for the real group
  // below, since a pre-filled identical name leaves the form's button disabled.
  await waitForStableProfileMount(w);
  await w.waitForTimeout(DIALOG_SETTLE_MS);
  await shot(w, 'join-set-profile');
  await enterSpaceIfPrompted(w, 'Robin B');

  // The host lays out at zero size (its content is absolutely positioned),
  // so wait on the heading inside it.
  await expect(w.locator('looking-for-peers .content h2')).toBeVisible({ timeout: 60_000 });

  for (const phase of JOIN_PHASES) {
    if (phase.stage !== 'no-peers') {
      await w.locator('looking-for-peers').evaluate(
        async (node, { stage, progress, detailsOpen }) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const el = node as any;
          el._unsubscribeMetrics?.();
          el.wantStage = () => undefined;
          const now = Date.now();
          const p = progress as Record<string, number | boolean | undefined>;
          el._progress = {
            stage: stage === 'synced' ? 'connected' : stage,
            peersFound: p.peersFound ?? 0,
            peersConnected: p.peersConnected ?? 0,
            dataReceived: p.dataReceived ?? 0,
            pendingFetches: p.pendingFetches ?? 0,
            activeRounds: p.activeRounds ?? 0,
            failedAttempts: p.failedAttempts ?? 0,
            lastAttemptAt:
              p.attemptAgoMs !== undefined ? now - (p.attemptAgoMs as number) : undefined,
            lastDataAt: p.receiving ? now : p.dataReceived ? now - 8000 : undefined,
            lastSuccessAt: p.peersConnected ? now - 1000 : undefined,
            lastFailureAt: p.failedAttempts ? now - 4000 : undefined,
            localOpCount: undefined,
            totalRounds: 0,
            totalFailures: 0,
            baseline: undefined,
          };
          el._now = now;
          el._gate = { shown: stage, shownAt: now, pending: undefined };
          await el.updateComplete;
          const details = el.shadowRoot?.querySelector('sl-details.sync-details');
          if (details) details.open = !!detailsOpen;
        },
        { stage: phase.stage, progress: phase.progress, detailsOpen: 'detailsOpen' in phase },
      );
    }
    // Stage icons, the folding Details panel and the badge all animate.
    await w.waitForTimeout(1200);
    await shot(w, phase.name);
  }
}

/**
 * Run an optional capture. These shots depend on timing or on the host's
 * network (a transient sync screen, UDP beacons between agents), so a miss
 * logs a warning and leaves the previous PNG in place rather than failing
 * the whole run.
 */
async function optionalShot(name: string, capture: () => Promise<void>) {
  try {
    await capture();
  } catch (e) {
    console.warn(`[guide-captures] skipped optional shot "${name}": ${(e as Error).message}`);
  }
}

/**
 * Capture hiding a member: the member's profile dialog with its Hide button,
 * the peer panel's Hidden section, and the same dialog with Unhide. Expects
 * the peers panel to be open. Unhides the member again, so later shots show
 * the full member list.
 */
async function captureHideMember(w: Page, nickname: string) {
  const dialog = w.locator('group-area-sidebar #member-profile');
  const dialogOpen = dialog.locator('sl-dialog[open]');
  const openProfile = async (row: ReturnType<Page['locator']>) => {
    await row.click();
    await expect(dialogOpen).toBeVisible({ timeout: 10_000 });
    await expect(dialog.locator('moss-profile-detail')).toContainText(nickname, {
      timeout: 15_000,
    });
    await w.mouse.move(640, 790);
    await w.waitForTimeout(DIALOG_SETTLE_MS);
  };
  const peers = w.locator('group-peers-status');

  await openProfile(peers.locator('.profile', { hasText: nickname }).first());
  await shot(w, 'member-profile-hide');
  await dialog.getByRole('button', { name: 'Hide', exact: true }).click();
  await expect(dialogOpen).toHaveCount(0, { timeout: 10_000 });

  try {
    await peers.getByText(/^Hidden \(\d+\)$/).click();
    const hiddenRow = peers.locator('.profile', { hasText: nickname }).last();
    await expect(hiddenRow).toBeVisible({ timeout: 10_000 });
    await w.mouse.move(640, 790);
    await w.waitForTimeout(DIALOG_SETTLE_MS);
    await shot(w, 'peer-status-hidden');

    await openProfile(hiddenRow);
    await shot(w, 'member-profile-unhide');
  } finally {
    if ((await dialogOpen.count()) === 0) {
      await openProfile(peers.locator('.profile', { hasText: nickname }).last());
    }
    await dialog.getByRole('button', { name: 'Unhide', exact: true }).click();
    await expect(dialogOpen).toHaveCount(0, { timeout: 10_000 });
  }
}

/** moss-app's MossAppState values (a numeric enum in moss-app.ts). */
const MOSS_APP_STATE = { LegacyKeystoreImport: 1, LegacyImportSummary: 2, Running: 9 } as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Capture the first-launch import screens: the offer to import from an
 * earlier Moss version, and the summary shown after the import.
 *
 * An e2e profile has no earlier version on disk, so the offer and the import
 * results are put on screen through the state moss-app would have set
 * (`_legacyImportOffer`, `_legacyProfileCopied`, `_legacyImportResults`), and
 * moss-app returns to Running afterwards. Run on a freshly booted agent with no
 * group yet, so returning to Running loses nothing.
 */
async function captureLegacyImportScreens(w: Page) {
  const setState = (state: number, data?: Record<string, unknown>) =>
    w.locator('moss-app').evaluate(
      async (node, { state, data }) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const el = node as any;
        Object.assign(el, data ?? {});
        el.state = state;
        await el.updateComplete;
      },
      { state, data },
    );

  try {
    await setState(MOSS_APP_STATE.LegacyKeystoreImport, {
      _legacyImportOffer: {
        mode: 'upgrade',
        profiles: [
          {
            appName: 'org.lightningrodlabs.moss-0.15',
            versionString: '0.15.7',
            profileName: 'default',
            keystorePath: '/nonexistent',
            lairVersion: undefined,
            lastUsed: Date.now() - 3 * DAY_MS,
          },
        ],
      },
    });
    await expect(w.locator('legacy-import-card')).toBeVisible({ timeout: 10_000 });
    // The offer card is taller than the capture viewport; grow the window so
    // its buttons are in the shot.
    await w.setViewportSize({ ...CAPTURE_VIEWPORT, height: 1000 });
    await w.waitForTimeout(DIALOG_SETTLE_MS);
    await shot(w, 'import-offer');
    await w.setViewportSize(CAPTURE_VIEWPORT);

    await setState(MOSS_APP_STATE.LegacyImportSummary, {
      _legacyProfileCopied: { identity: true, groups: true },
      _legacyImportResults: [
        {
          groupName: 'Book Club',
          status: 'created',
          installedTools: ['KanDo', 'Notebooks'],
          skippedTools: [{ name: 'Emergence', reason: 'not-available' }],
        },
        { groupName: 'Garden Collective', status: 'joined', toolsAwaitingProgenitor: 2 },
      ],
    });
    await expect(w.locator('legacy-import-summary')).toBeVisible({ timeout: 10_000 });
    await w.waitForTimeout(DIALOG_SETTLE_MS);
    await shot(w, 'import-summary');
  } finally {
    await setState(MOSS_APP_STATE.Running);
    await expect(w.locator('main-dashboard')).toBeVisible({ timeout: 30_000 });
  }
}

/**
 * Example feedback records for the Feedback tab: one open issue with a team
 * reply that is not read yet, one closed issue. Shaped like
 * FeedbackRecordSummary (src/main/feedback/recordStore.ts).
 */
function exampleFeedbackRecords(reporterId: string | undefined) {
  const nowSec = Math.floor(Date.now() / 1000);
  const base = {
    mossVersion: '0.16.0',
    os: 'linux',
    reporterId,
    createdVia: 'worker',
  };
  return [
    {
      ...base,
      id: `${(nowSec - 2 * 86400) * 1000}-a1b2c3`,
      text: 'The Invite People button is hard to find when the peer panel is open.',
      timestamp: (nowSec - 2 * 86400) * 1000,
      issueNumber: 412,
      issueUrl: 'https://github.com/lightningrodlabs/moss/issues/412',
      state: 'open',
      title: 'Invite People button is hard to find',
      lastReadAt: nowSec - 86400,
      comments: [
        {
          id: 1,
          authorLogin: 'moss-team',
          authorAssociation: 'MEMBER',
          postedForReporter: false,
          body: 'Thanks! Does this happen in every group, or only in large ones?',
          createdAt: nowSec - 3600,
          updatedAt: nowSec - 3600,
          deleted: false,
        },
      ],
    },
    {
      ...base,
      id: `${(nowSec - 9 * 86400) * 1000}-d4e5f6`,
      text: 'The tool library search does not find tools by their subtitle.',
      timestamp: (nowSec - 9 * 86400) * 1000,
      issueNumber: 388,
      issueUrl: 'https://github.com/lightningrodlabs/moss/issues/388',
      state: 'closed',
      stateReason: 'completed',
      title: 'Tool library search ignores subtitles',
      lastReadAt: nowSec,
      comments: [],
    },
  ];
}

/**
 * Capture the Feedback tab with example threads, then the feedback flow:
 * the trigger button, the area selection, and the filled-in dialog.
 *
 * Design Feedback Mode is switched on for real. The threads are put on screen
 * through feedback-settings' own state once its first sync has finished, since
 * an e2e profile has never filed an issue. The dialog is opened through the
 * controller's area-selected handler with a fixed area, as a drag across the
 * selector would. Run last: the trigger button stays in later windows.
 */
async function captureFeedback(app: ElectronApplication, w: Page) {
  await openSettings(w);
  await w.locator('moss-settings').getByRole('button', { name: 'Feedback', exact: true }).click();
  const settings = w.locator('feedback-settings');
  await expect(settings).toBeVisible({ timeout: 10_000 });
  const modeSwitch = settings.locator('sl-switch');
  await modeSwitch.evaluate((el) => (el as HTMLElement).click());
  await expect(modeSwitch).toHaveAttribute('checked', '', { timeout: 5_000 });
  await expect
    .poll(
      () =>
        settings.evaluate((el) => (el as unknown as { _loadingHistory: boolean })._loadingHistory),
      { timeout: 20_000 },
    )
    .toBe(false);
  // Let the sync that follows the first load finish, so it does not replace the seeded records.
  await w.waitForTimeout(3000);

  await settings.evaluate(async (node, records) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const el = node as any;
    el._records = (records as Array<Record<string, unknown>>).map((r) => ({
      ...r,
      reporterId: el._reporterId,
    }));
    await el.updateComplete;
  }, exampleFeedbackRecords(undefined));
  const firstCard = w.locator('feedback-issue-card').first();
  await expect(firstCard).toBeVisible({ timeout: 10_000 });
  await shotDialog(w, 'settings-feedback', '#settings-dialog sl-dialog[open]');

  // Expanded without the click handler, which would mark the reply read over IPC.
  await firstCard.evaluate(async (node) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const el = node as any;
    el._expanded = true;
    el._reply = 'Only in large groups, where the member list is long.';
    await el.updateComplete;
  });
  await w.waitForTimeout(DIALOG_SETTLE_MS);
  await shotDialog(w, 'settings-feedback-thread', '#settings-dialog sl-dialog[open]');
  await hideDialog(w, 'settings-dialog');

  const trigger = w.locator('design-feedback-controller .feedback-trigger');
  await expect(trigger).toBeVisible({ timeout: 10_000 });
  await w.mouse.move(640, 400);
  await w.waitForTimeout(DIALOG_SETTLE_MS);
  // A small crop of the top-left corner, with an arrow on the trigger.
  const removeArrow = await pointArrowAt(w, trigger);
  await shotRegion(w, 'feedback-trigger', { x: 0, y: 0, width: 300, height: 180 });
  await removeArrow();

  // The capture IPC screenshots the focused window, and nothing has focus under xvfb.
  await (await app.browserWindow(w)).evaluate((bw) => bw.focus());
  await trigger.click();
  // The host lays out at zero size (its overlay is fixed-positioned), so wait on its hint.
  await expect(
    w.locator('feedback-area-selector').getByText('Click and drag to select an area'),
  ).toBeVisible({ timeout: 15_000 });
  await w.waitForTimeout(DIALOG_SETTLE_MS);
  await shot(w, 'feedback-area-select');

  await w.locator('design-feedback-controller').evaluate(async (node) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const el = node as any;
    await el._onAreaSelected(
      new CustomEvent('area-selected', { detail: { x: 0, y: 0, width: 760, height: 460 } }),
    );
  });
  const dialog = w.locator('feedback-dialog');
  await expect(dialog.locator('sl-dialog[open]')).toBeVisible({ timeout: 15_000 });
  await dialog
    .locator('sl-textarea textarea')
    .fill('The group name is cut off when it is longer than the sidebar.');
  await dialog.locator('sl-input input').fill('alex-reads');
  await shotDialog(w, 'feedback-dialog', 'feedback-dialog sl-dialog[open]');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog.locator('sl-dialog[open]')).toHaveCount(0, { timeout: 10_000 });
}

/** Open About Moss from the application menu and capture its window. */
/**
 * Open Vines in the group and capture the profile form it shows on first
 * launch. Moss keeps the iframes of Tools opened earlier, so the wait looks
 * for the form's heading in every frame instead of the first iframe.
 */
async function captureVinesProfilePrompt(w: Page) {
  await w
    .locator('group-area-sidebar applet-sidebar-button')
    .filter({ has: w.locator('img[alt="Vines Tool icon"]') })
    .click();
  await expect
    .poll(
      async () => {
        for (const frame of w.frames()) {
          const heading = frame.getByText('Import Profile into Vines');
          if (await heading.isVisible().catch(() => false)) return true;
        }
        return false;
      },
      { timeout: 120_000 },
    )
    .toBe(true);
  // Crop to the middle of the Tool pane, around the form. The sidebar keeps
  // the Vines tooltip open after the click, and it reaches into the pane up
  // to about x = 315.
  await w.waitForTimeout(DIALOG_SETTLE_MS);
  await shotRegion(w, 'vines-profile-prompt', { x: 330, y: 0, width: 868, height: 560 });
}

async function captureAboutWindow(app: ElectronApplication) {
  const opened = app.waitForEvent('window', { timeout: 15_000 });
  await app.evaluate(({ Menu }) => {
    const items = (Menu.getApplicationMenu()?.items ?? []).flatMap((m) => m.submenu?.items ?? []);
    const about = items.find((i) => i.label === 'About Moss');
    if (!about) throw new Error('About Moss menu item not found');
    about.click();
  });
  const about = await opened;
  await about.waitForLoadState('load');
  await about.waitForTimeout(1500);
  await shot(about, 'about-moss');
  await about.close();
}

// =============================================================================
// The single capture flow
// =============================================================================

test('guide captures', async ({ moss, secondAgent }) => {
  // Three agents, five tool installs and ~35 shots.
  test.setTimeout(900_000);

  // ===========================================================================
  // Agent 1 (Alex): solo states + creation
  // ===========================================================================
  const w1 = moss.mainWindow;
  await waitForBoot(w1, 90_000);
  await startFreshIfLegacyImport(w1);
  await prepareForCapture(w1);

  // ---- import-offer / import-summary (first launch after an upgrade) ------
  await optionalShot('import-offer', () => captureLegacyImportScreens(w1));

  // ---- home-screen --------------------------------------------------------
  await shot(w1, 'home-screen');

  // ---- add-group-dialog ---------------------------------------------------
  await w1.locator('groups-sidebar').getByRole('button', { name: 'Add Group' }).click();
  await shotDialog(w1, 'add-group-dialog', '#add-group-dialog sl-dialog[open]');

  // ---- create-group-dialog (the form before submitting) -------------------
  await w1.getByRole('button', { name: /create group/i }).click();
  await expect(w1.locator('#add-group-dialog sl-dialog[open]')).toHaveCount(0, {
    timeout: 10_000,
  });
  await shotDialog(w1, 'create-group-dialog', 'create-group-dialog sl-dialog[open]');
  await w1.keyboard.press('Escape');
  await expect(w1.locator('create-group-dialog sl-dialog[open]')).toHaveCount(0, {
    timeout: 10_000,
  });

  // ---- group-created (empty group, just-after-create, alone) --------------
  await createGroupFromMainDashboard(w1, { ...GROUP, nickname: ALEX });
  await setProfile(w1, ALEX);
  await expect(w1.locator('groups-sidebar group-sidebar-button')).toHaveCount(1, {
    timeout: 30_000,
  });
  await w1.waitForTimeout(500);
  await shot(w1, 'group-created');

  // Seed the dashboard with a description tile while it's still just Alex.
  await seedGroupDashboard(w1, GROUP_DESCRIPTION);

  // ---- group-dashboard (populated tile dashboard) -------------------------
  await w1.waitForTimeout(500);
  await shot(w1, 'group-dashboard');

  // ---- foyer-info-dialog (a small moss-dialog, in both schemes) -----------
  await w1.locator('foyer-stream .info').first().click();
  await shotDialog(w1, 'foyer-info-dialog', '#foyer-info-dialog sl-dialog[open]');
  await w1.keyboard.press('Escape');
  await expect(w1.locator('#foyer-info-dialog sl-dialog[open]')).toHaveCount(0, {
    timeout: 10_000,
  });

  // Generate the invite link the joiners need.
  const link = await getCurrentGroupInviteLink(w1);

  // ===========================================================================
  // Agent 2 (Sam): boot, capture the join dialog mid-fill, complete the join
  // ===========================================================================
  const a2 = await secondAgent();
  const w2 = a2.mainWindow;
  await waitForBoot(w2, 90_000);
  await startFreshIfLegacyImport(w2);
  await prepareForCapture(w2);

  await w2.getByRole('button', { name: 'Add Group' }).click();
  await w2
    .getByRole('button', { name: /join group/i })
    .first()
    .click();
  const joinDialog = w2.locator('join-group-dialog');
  await expect(w2.locator('join-group-dialog sl-dialog[open]')).toBeVisible({
    timeout: 10_000,
  });
  await joinDialog.getByLabel(/invite link/i).fill(link);
  await shotDialog(w2, 'join-group-dialog', 'join-group-dialog sl-dialog[open]');

  // ---- join-local-network (Scan Local Network tab) ------------------------
  // Alex lists Book Club on the local network so Sam's scan has a row to
  // show. Both agents run on this machine; if the beacons do not reach each
  // other the shot still shows the pane, just with an empty list.
  await optionalShot('join-local-network', async () => {
    await w1.locator('group-home').getByRole('button', { name: 'Invite People' }).click();
    await w1.locator('invite-people-dialog button.mode', { hasText: 'Local Network Scan' }).click();
    await w1.locator('local-network-invite').getByRole('button', { name: 'List Group' }).click();

    await joinDialog.locator('button.mode', { hasText: 'Scan Local Network' }).click();
    await expect(joinDialog.locator('local-network-join')).toBeVisible({ timeout: 10_000 });
    await joinDialog
      .locator('local-network-join .offer')
      .first()
      .waitFor({ state: 'visible', timeout: 15_000 })
      .catch(() => undefined);
    await w2.waitForTimeout(DIALOG_SETTLE_MS);
    await shot(w2, 'join-local-network');
  });
  // Back to the invitation tab on both sides, whatever happened above.
  await joinDialog.locator('button.mode', { hasText: 'Use Invitation' }).click();
  if ((await w1.locator('invite-people-dialog sl-dialog[open]').count()) > 0) {
    await w1
      .locator('invite-people-dialog #invite-member-dialog')
      .evaluate((el) => (el as unknown as { hide(): void }).hide());
    await expect(w1.locator('invite-people-dialog sl-dialog[open]')).toHaveCount(0, {
      timeout: 10_000,
    });
  }
  await joinDialog.getByLabel(/invite link/i).fill(link);

  // Submit the dialog directly (don't re-run joinGroupByInviteLink — that
  // would try to re-open Add Group from scratch).
  await joinDialog.locator('button[type="submit"]').click();
  await expect(joinDialog.locator('sl-dialog[open]')).toHaveCount(0, {
    timeout: 120_000,
  });
  // Brief settle: after the join dialog closes Moss can briefly mount
  // moss-create-profile twice while the first-entry view re-renders. Give
  // it a beat before enterSpaceIfPrompted goes looking for the form.
  await w2.waitForTimeout(1500);
  await setProfile(w2, SAM);

  // Wait for Agent 1 to see Agent 2 before launching Agent 3. A serial
  // join-then-converge is more reliable than two near-simultaneous joins —
  // when agent 3 joins into a group whose members are already converged,
  // its profile-create write succeeds first try. (expectPeerCount opens
  // the peers panel on w1 as a side effect; close it again afterwards so
  // it doesn't pollute later captures.)
  await enterGroup(w1);
  await expectPeerCount(w1, 2, 120_000);
  await collapsePeersPanel(w1);

  // ===========================================================================
  // Agent 3 (Robin): boot, join quietly
  // ===========================================================================
  const a3 = await secondAgent();
  const w3 = a3.mainWindow;
  await waitForBoot(w3, 90_000);
  await startFreshIfLegacyImport(w3);
  await prepareForCapture(w3);

  // ---- join-sync-* (the waiting screen, one shot per joining phase) -------
  await captureJoinPhases(w3, link);

  await joinGroupByInviteLink(w3, link);
  await w3.waitForTimeout(1500);
  await setProfile(w3, ROBIN);

  // ===========================================================================
  // Back to Agent 1: wait for both peers to be discovered, then drive the
  // rest of the captures from a populated group.
  // ===========================================================================
  await enterGroup(w1);
  await expectPeerCount(w1, 3, 120_000);

  // expectPeerCount left the peers panel open — perfect for peer-status-panel.
  await w1.waitForTimeout(800);
  await shot(w1, 'peer-status-panel');

  // ---- member-profile-hide / peer-status-hidden / member-profile-unhide ---
  await optionalShot('member-profile-hide', () => captureHideMember(w1, SAM));
  // Collapse the panel before continuing: it has its own Invite People
  // button which otherwise collides with the group-home one below.
  await collapsePeersPanel(w1);

  // ---- invite-people-dialog ----------------------------------------------
  await w1.locator('group-home').getByRole('button', { name: 'Invite People' }).click();
  await shotDialog(w1, 'invite-people-dialog', 'invite-people-dialog sl-dialog[open]');

  // ---- invite-local-network (Local Network Scan tab) ----------------------
  await w1.locator('invite-people-dialog button.mode', { hasText: 'Local Network Scan' }).click();
  await expect(w1.locator('local-network-invite')).toBeVisible({ timeout: 10_000 });
  await w1.waitForTimeout(DIALOG_SETTLE_MS);
  await shot(w1, 'invite-local-network');
  await w1.keyboard.press('Escape');
  await expect(w1.locator('invite-people-dialog sl-dialog[open]')).toHaveCount(0, {
    timeout: 10_000,
  });

  // ---- group-context-menu (right-click a group in the sidebar) ------------
  // Let the invite dialog finish fading out first. After the right-click the
  // pointer moves away so the button's hover tooltip does not cover the menu.
  await w1.waitForTimeout(DIALOG_SETTLE_MS);
  await w1.locator('groups-sidebar group-sidebar-button').first().click({ button: 'right' });
  await w1.mouse.move(640, 400);
  await expect(w1.locator('groups-sidebar .context-menu')).toBeVisible({ timeout: 10_000 });
  await w1.waitForTimeout(DIALOG_SETTLE_MS);
  await shot(w1, 'group-context-menu');
  await w1.keyboard.press('Escape');
  if ((await w1.locator('groups-sidebar .context-menu').count()) > 0) {
    // Any click outside the menu closes it.
    await w1.locator('group-home').click({ position: { x: 400, y: 10 } });
  }
  await expect(w1.locator('groups-sidebar .context-menu')).toHaveCount(0, { timeout: 10_000 });

  // ---- group settings → Members / My Profile / Danger Zone ----------------
  await openGroupSettings(w1);
  await w1.locator('group-settings').getByRole('button', { name: 'Members' }).click();
  await shotDialog(w1, 'group-members-roles', '#group-settings-dialog sl-dialog[open]');

  await w1.locator('group-settings').getByRole('button', { name: 'My Profile' }).click();
  await expect(w1.locator('#group-settings my-profile-settings')).toBeVisible({
    timeout: 10_000,
  });
  await shotDialog(w1, 'profile-per-group', '#group-settings-dialog sl-dialog[open]');

  await w1.locator('group-settings').getByRole('button', { name: 'Danger Zone' }).click();
  await shotDialog(w1, 'group-danger-zone', '#group-settings-dialog sl-dialog[open]');
  await hideDialog(w1, 'group-settings-dialog');

  // ---- moss settings tabs -------------------------------------------------
  await openSettings(w1);
  await expect(w1.locator('moss-settings')).toBeVisible({ timeout: 10_000 });

  await w1.locator('moss-settings').getByRole('button', { name: 'Profile', exact: true }).click();
  await expect(w1.locator('moss-profile-settings')).toBeVisible({ timeout: 10_000 });
  await shotDialog(w1, 'profile-global', '#settings-dialog sl-dialog[open]');

  await w1.locator('moss-settings').getByRole('button', { name: 'Notifications' }).click();
  await expect(w1.locator('moss-notification-sound-settings')).toBeVisible({
    timeout: 10_000,
  });
  await shotDialog(w1, 'notification-sounds', '#settings-dialog sl-dialog[open]');

  await openLanguageTab(w1);
  await shotDialog(w1, 'settings-language', '#settings-dialog sl-dialog[open]');
  await openAppearanceTab(w1);
  await shotDialog(w1, 'settings-appearance', '#settings-dialog sl-dialog[open]');

  // ---- Services tab: Audio Sources and Transcription sub-tabs -------------
  await w1.locator('moss-settings').getByRole('button', { name: 'Services', exact: true }).click();
  await expect(w1.locator('moss-audio-sources-settings')).toBeVisible({ timeout: 10_000 });
  await shotDialog(w1, 'settings-services-audio-sources', '#settings-dialog sl-dialog[open]');

  // ---- settings-services-audio-check (ⓘ → Technical details) --------------
  // The availability check probes the system's audio stack, so the shot shows
  // the block before the button is pressed.
  await optionalShot('settings-services-audio-check', async () => {
    const audio = w1.locator('moss-audio-sources-settings');
    await audio.getByRole('button', { name: 'About audio capture' }).click();
    const about = audio.locator('#about-dialog sl-dialog[open]');
    await expect(about).toBeVisible({ timeout: 10_000 });
    await audio.locator('#about-dialog sl-details').evaluate(async (node) => {
      const details = node as HTMLElement & { show(): Promise<void> };
      await details.show();
    });
    await w1.waitForTimeout(DIALOG_SETTLE_MS);
    await shot(w1, 'settings-services-audio-check');
    await audio
      .locator('#about-dialog')
      .evaluate((el) => (el as unknown as { hide(): void }).hide());
    await expect(about).toHaveCount(0, { timeout: 10_000 });
  });

  await w1
    .locator('moss-services-settings')
    .getByRole('button', { name: 'Transcription', exact: true })
    .click();
  await expect(w1.locator('moss-transcription-settings')).toBeVisible({ timeout: 10_000 });
  await shotDialog(w1, 'settings-services-transcription', '#settings-dialog sl-dialog[open]');

  await w1
    .locator('moss-services-settings')
    .getByRole('button', { name: 'Local Discovery', exact: true })
    .click();
  await expect(w1.locator('moss-lan-discovery-settings')).toBeVisible({ timeout: 10_000 });
  await shotDialog(w1, 'settings-services-local-discovery', '#settings-dialog sl-dialog[open]');

  await w1
    .locator('moss-settings')
    .getByRole('button', { name: 'Danger Zone', exact: true })
    .click();
  await expect(w1.locator('moss-danger-zone-settings')).toBeVisible({ timeout: 10_000 });
  await shotDialog(w1, 'moss-danger-zone', '#settings-dialog sl-dialog[open]');
  await hideDialog(w1, 'settings-dialog');

  // ---- tool-library + tool-details-dialog --------------------------------
  await openToolLibrary(w1);
  await shot(w1, 'tool-library');
  // KanDo's detail dialog is the one we want for this shot. Click its card
  // title (scoped to the cards, not the library's filter <select> options).
  await openToolCard(w1, 'KanDo');
  await expect(w1.locator('library-tool-details')).toBeVisible({ timeout: 15_000 });
  await w1.waitForTimeout(DIALOG_SETTLE_MS);
  await shot(w1, 'tool-details-dialog');
  await w1.keyboard.press('Escape');

  // ---- install Emergence first, disable it so the final toast is from
  //      Vines ("Installation successful") not "Tool disabled" ------------
  await installTool(w1, 'Emergence', GROUP.name);
  await enterGroup(w1);
  await openGroupSettings(w1);
  await w1.locator('group-settings').getByRole('button', { name: 'Group Tools' }).click();
  await w1.locator('applet-settings-card:has-text("Emergence") sl-switch').click();
  await w1.waitForTimeout(600);
  await hideDialog(w1, 'group-settings-dialog');

  // ---- install the rest in reverse order ----------------------------------
  for (const toolName of TOOLS_TO_INSTALL_AFTER_EMERGENCE) {
    await installTool(w1, toolName, GROUP.name);
  }
  await enterGroup(w1);

  // ---- tool-installed-in-group -------------------------------------------
  await shot(w1, 'tool-installed-in-group');

  // ---- group-tools-settings (Active sub-tab; Emergence still disabled) ---
  await openGroupSettings(w1);
  await w1.locator('group-settings').getByRole('button', { name: 'Group Tools' }).click();
  await w1.waitForTimeout(500);
  await shotDialog(w1, 'group-tools-settings', '#group-settings-dialog sl-dialog[open]');
  await hideDialog(w1, 'group-settings-dialog');

  // ---- tool-library-on-this-computer -------------------------------------
  // Installed Tools carry an "On this computer" badge in the library, and the
  // Tag filter can narrow the list to them. Taken this late so the last
  // install's toast is gone.
  await optionalShot('tool-library-on-this-computer', async () => {
    await openToolLibrary(w1);
    // The library loads its list once, when first opened, so it does not yet
    // know about the Tools installed since. Ask it to load again.
    await w1
      .locator('tool-library')
      .evaluate((el) => (el as unknown as { fetchToolLists(): Promise<void> }).fetchToolLists());
    const tagSelect = w1.locator('tool-library select.sort-select').filter({
      has: w1.locator('option[value="__on_this_computer__"]'),
    });
    await tagSelect.waitFor({ state: 'attached', timeout: 20_000 });
    await tagSelect.selectOption('__on_this_computer__');
    await expect(w1.locator('installable-tools .local-badge').first()).toBeVisible({
      timeout: 15_000,
    });
    // The list keeps its scroll position; bring the first row of cards, badge
    // included, back to the top.
    await w1
      .locator('installable-tools .local-badge')
      .first()
      .evaluate((badge) => (badge.closest('.tool') ?? badge).scrollIntoView({ block: 'start' }));
    // Park the pointer away from the sidebar so no tooltip is in the shot.
    await w1.mouse.move(640, 60);
    await w1.waitForTimeout(DIALOG_SETTLE_MS);
    await shot(w1, 'tool-library-on-this-computer');
  });

  // ---- pocket -------------------------------------------------------------
  // Captured last, once the group has tools installed — showing the Pocket
  // against a populated group reads better than an empty just-created one.
  await enterGroup(w1);
  await w1.keyboard.press('Alt+s');
  await shotDialog(w1, 'pocket', '#pocket sl-dialog[open]');
  await hideDialog(w1, 'pocket');

  // ---- vines-profile-prompt -----------------------------------------------
  await optionalShot('vines-profile-prompt', () => captureVinesProfilePrompt(w1));

  // ---- about-moss ---------------------------------------------------------
  await optionalShot('about-moss', () => captureAboutWindow(moss.app));

  // ---- settings-feedback / feedback-* --------------------------------------
  await optionalShot('settings-feedback', () => captureFeedback(moss.app, w1));

  await finishTour();
});
