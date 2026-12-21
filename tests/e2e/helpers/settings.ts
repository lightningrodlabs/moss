import { Page, expect } from '@playwright/test';

/**
 * Helpers for the settings / profile / language flows under
 * src/renderer/src/elements/_new_design/moss-settings/.
 */

/**
 * Go to the Moss home page with the sidebar "M" button, which carries
 * aria-label starting with "My Moss" (see main-dashboard.ts).
 */
export async function goHome(page: Page) {
  // The label gains a suffix while feedback replies are unread.
  await page.getByRole('button', { name: /^My Moss/ }).click();
}

/**
 * Open the settings dialog from the home page. The gear button in the top
 * right corner (see home-actions.ts) is icon-only but carries
 * aria-label="Settings", so role-based lookup works.
 */
export async function openSettings(page: Page) {
  await goHome(page);
  await page.locator('home-actions').getByRole('button', { name: 'Settings' }).click();
}

/**
 * Switch to the Language tab in moss-settings. Tabs are plain <button class="tab">
 * with msg() text content, not role="tab" — so we look up by the button name.
 */
export async function openLanguageTab(page: Page) {
  await page
    .locator('moss-settings')
    .getByRole('button', { name: /language|sprache|langue|idioma|dil/i })
    .click();
}

/** Open Settings > Appearance. Expects the settings dialog to be open. */
export async function openAppearanceTab(page: Page) {
  await page.locator('moss-settings').getByRole('button', { name: 'Appearance' }).click();
  await expect(page.locator('moss-appearance-settings')).toBeVisible();
}

/**
 * Pick a locale by its short code (e.g. 'de', 'fr', 'es'). The picker is a
 * native <select id="locale-select"> inside <moss-language-settings>.
 */
export async function selectLocale(page: Page, locale: string) {
  await page.locator('moss-language-settings #locale-select').selectOption(locale);
}

export async function expectLocalizedString(page: Page, expected: RegExp) {
  await expect(page.getByText(expected)).toBeVisible({ timeout: 10_000 });
}
