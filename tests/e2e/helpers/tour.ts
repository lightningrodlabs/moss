import type { Locator, Page } from '@playwright/test';

/**
 * The UI tour: the e2e flows that drive Moss through its screens, and the
 * consumers that look at each screen on the way.
 *
 * A flow calls `visit` at each capture point. What happens there depends on
 * the consumers of this run: the guide consumer writes one PNG for the user
 * guide, and the theme consumer looks at the screen in both color schemes.
 */

/** One screen state that a flow stops at. */
export interface CapturePoint {
  /** The file stem and report key of this point, for example `create-group-dialog`. */
  name: string;
  page: Page;
  /** Look at this element only. */
  target?: Locator;
  /** Look at this region only, in CSS pixels from the top-left of the window. */
  clip?: { x: number; y: number; width: number; height: number };
  /**
   * A screen state that the theme audit needs but the user guide does not
   * show, for example a hover or a debugging view.
   */
  themeOnly?: boolean;
}

export interface TourConsumer {
  visit(point: CapturePoint): Promise<void>;
  /** Called once after the last capture point. */
  finish?(): Promise<void>;
}

export const TOUR_CONSUMER_NAMES = ['guide', 'theme'] as const;
export type TourConsumerName = (typeof TOUR_CONSUMER_NAMES)[number];

/**
 * The consumers that `MOSS_TOUR_CONSUMERS` selects, as a comma-separated list.
 * Without the variable, the tour writes the user-guide screenshots.
 */
export function selectedConsumerNames(env: string | undefined): TourConsumerName[] {
  const names = (env ?? 'guide')
    .split(',')
    .map((n) => n.trim())
    .filter((n) => n.length > 0);
  for (const name of names) {
    if (!(TOUR_CONSUMER_NAMES as readonly string[]).includes(name)) {
      throw new Error(
        `MOSS_TOUR_CONSUMERS: unknown consumer "${name}". Use: ${TOUR_CONSUMER_NAMES.join(', ')}`,
      );
    }
  }
  return names as TourConsumerName[];
}

let consumers: TourConsumer[] | undefined;

async function loadConsumers(): Promise<TourConsumer[]> {
  if (consumers) return consumers;
  const loaded: TourConsumer[] = [];
  for (const name of selectedConsumerNames(process.env.MOSS_TOUR_CONSUMERS)) {
    if (name === 'guide') loaded.push((await import('./guideCapture')).guideConsumer());
    if (name === 'theme') loaded.push((await import('./themeCapture')).themeConsumer());
  }
  consumers = loaded;
  return loaded;
}

/** Shows one capture point to every consumer of this run. */
export async function visit(point: CapturePoint): Promise<void> {
  for (const consumer of await loadConsumers()) await consumer.visit(point);
}

/** Lets every consumer write its results. Call once at the end of a flow. */
export async function finishTour(): Promise<void> {
  for (const consumer of await loadConsumers()) await consumer.finish?.();
}
