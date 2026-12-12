import path from 'node:path';
import fs from 'node:fs';
import type { CapturePoint, TourConsumer } from './tour';

/**
 * Where the user-guide PNGs land: the VitePress public dir of the user-docs
 * repo, so the guide can reference them as `/screenshots/<name>.png`.
 * Override with MOSS_DOCS_SCREENSHOT_DIR if the docs repo lives elsewhere.
 */
export const SCREENSHOT_DIR =
  process.env.MOSS_DOCS_SCREENSHOT_DIR ??
  path.resolve(
    __dirname,
    // tests/e2e/helpers -> e2e -> tests -> <moss checkout> -> holochain
    // -> metacurrency -> code, where moss-user-docs lives as a sibling.
    '..',
    '..',
    '..',
    '..',
    '..',
    '..',
    'moss-user-docs',
    'docs',
    'public',
    'screenshots',
  );

/** Writes one PNG per capture point for the user guide. */
export function guideConsumer(): TourConsumer {
  return {
    async visit({ name, page, target, clip, themeOnly }: CapturePoint) {
      if (themeOnly) return;
      fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
      const file = path.join(SCREENSHOT_DIR, `${name}.png`);
      if (target) await target.screenshot({ path: file });
      else await page.screenshot({ path: file, clip });
    },
  };
}
