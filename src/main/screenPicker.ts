import { app, BrowserWindow, desktopCapturer, ipcMain, IpcMainInvokeEvent, screen } from 'electron';
import { is } from '@electron-toolkit/utils';
import path from 'path';
import {
  displayForSource,
  dragToShareArea,
  MIN_AREA_SIDE_DIP,
  Rect,
  ShareAreaFractions,
} from './screenArea';
import { colorSchemeQuery } from './nativeThemeSource';

/**
 * The "Select Screen or Window" picker, and the overlay window where the user
 * drags the portion of a screen to share.
 *
 * Whole mode resolves only a source id. Area mode also offers "Portion of
 * screen" on each screen whose display can be found; Share in the overlay
 * resolves the source id with the dragged area, Cancel returns to the picker.
 */

export type PickerMode = 'whole' | 'area';

export type ScreenPickerResult = { sourceId: string; area: ShareAreaFractions | null };

export type MediaSourceInfo = {
  name: string;
  id: string;
  thumbnail: string;
  aspectRatio: number;
  /** "Portion of screen" is offered for this source. */
  portionAvailable: boolean;
};

export type ScreenAreaOverlayInfo = { minSideDip: number };

const PICKER_TITLE = 'Select Screen or Window';
const CANCELED = 'Selection canceled by user.';

type Overlay = { window: BrowserWindow; sourceId: string; displayBounds: Rect };

type PickerSession = {
  mode: PickerMode;
  window: BrowserWindow;
  resolve: (r: ScreenPickerResult) => void;
  reject: (reason: string) => void;
  overlay: Overlay | null;
  /** Display bounds per screen source id, from the last `get-media-sources`. */
  displays: Map<string, Rect>;
  done: boolean;
};

let session: PickerSession | null = null;

/**
 * On a native Wayland session the compositor decides where a window goes, so
 * an overlay cannot be placed on a chosen display. XWayland (forced with
 * `--ozone-platform=x11`) places it as asked.
 */
function overlayPlacementReliable(): boolean {
  if (process.platform !== 'linux') return true;
  if (!process.env.WAYLAND_DISPLAY) return true;
  return app.commandLine.getSwitchValue('ozone-platform') === 'x11';
}

function loadRendererPage(window: BrowserWindow, page: string): void {
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    window.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/${page}`);
  } else {
    window.loadFile(path.join(__dirname, '../renderer', page), { query: colorSchemeQuery() });
  }
}

function openPicker(mode: PickerMode): Promise<ScreenPickerResult> {
  if (session) return Promise.reject('Cannot select multiple screens/windows at once.');
  const window = new BrowserWindow({
    height: 800,
    width: 1200,
    minimizable: false,
    autoHideMenuBar: true,
    title: PICKER_TITLE,
    webPreferences: {
      preload: path.resolve(__dirname, '../preload/selectmediasource.js'),
      safeDialogs: true,
    },
  });
  return new Promise<ScreenPickerResult>((resolve, reject) => {
    const current: PickerSession = {
      mode,
      window,
      resolve,
      reject,
      overlay: null,
      displays: new Map(),
      done: false,
    };
    session = current;
    window.on('closed', () => {
      if (session === current) session = null;
      closeOverlay(current);
      if (!current.done) {
        current.done = true;
        reject(CANCELED);
      }
    });
    loadRendererPage(window, 'selectmediasource.html');
  });
}

function closeOverlay(s: PickerSession): void {
  const overlay = s.overlay;
  s.overlay = null;
  if (overlay && !overlay.window.isDestroyed()) overlay.window.close();
}

function finish(s: PickerSession, result: ScreenPickerResult): void {
  if (s.done) return;
  s.done = true;
  if (!s.window.isDestroyed()) s.window.close();
  s.resolve(result);
}

async function listSources(s: PickerSession): Promise<MediaSourceInfo[]> {
  const sources = await desktopCapturer.getSources({ types: ['window', 'screen'] });
  const displays = screen.getAllDisplays();
  const offerPortion = s.mode === 'area' && overlayPlacementReliable();
  s.displays.clear();
  return sources.map((source) => {
    let portionAvailable = false;
    if (offerPortion && source.id.startsWith('screen')) {
      const display = displayForSource(source.display_id, displays);
      if (display) {
        s.displays.set(source.id, display.bounds);
        portionAvailable = true;
      }
    }
    return {
      name: source.name,
      id: source.id,
      thumbnail: source.thumbnail.toDataURL(),
      aspectRatio: source.thumbnail.getAspectRatio(),
      portionAvailable,
    };
  });
}

function openOverlay(s: PickerSession, sourceId: string): void {
  const displayBounds = s.displays.get(sourceId);
  if (!displayBounds) throw new Error(`No display known for source ${sourceId}.`);
  if (s.overlay) return;
  // An X11 window manager keeps a normal window inside the work area, off its
  // panels, so the overlay would not cover the whole display. Fullscreen is
  // placed over the whole monitor the window is on; the window manager only
  // applies it to a resizable window.
  const fullscreen = process.platform === 'linux';
  const window = new BrowserWindow({
    ...displayBounds,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: fullscreen,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: fullscreen,
    hasShadow: false,
    enableLargerThanScreen: true,
    show: false,
    title: 'Select Area',
    webPreferences: {
      preload: path.resolve(__dirname, '../preload/screenarea.js'),
      safeDialogs: true,
    },
  });
  const overlay: Overlay = { window, sourceId, displayBounds };
  s.overlay = overlay;
  window.setAlwaysOnTop(true, 'screen-saver');
  window.once('ready-to-show', () => {
    window.setBounds(displayBounds);
    window.show();
    if (fullscreen) window.setFullScreen(true);
    window.focus();
  });
  // Share detaches the overlay before closing it; any other close is Cancel.
  window.on('closed', () => {
    if (s.overlay !== overlay) return;
    s.overlay = null;
    if (!s.done && !s.window.isDestroyed()) s.window.show();
  });
  s.window.hide();
  loadRendererPage(window, 'screenarea.html');
}

/** Resolves once the overlay window is gone, so the Tool's capture cannot see it. */
function closeOverlayAndWait(overlay: Overlay): Promise<void> {
  return new Promise((resolve) => {
    if (overlay.window.isDestroyed()) return resolve();
    overlay.window.once('closed', () => resolve());
    overlay.window.hide();
    overlay.window.close();
  });
}

function pickerSessionFor(e: IpcMainInvokeEvent): PickerSession {
  if (!session || session.window.isDestroyed() || e.sender !== session.window.webContents)
    throw new Error('Not the screen picker window.');
  return session;
}

function overlaySessionFor(e: IpcMainInvokeEvent): { s: PickerSession; overlay: Overlay } {
  const overlay = session?.overlay;
  if (!session || !overlay || e.sender !== overlay.window.webContents)
    throw new Error('Not the screen area overlay window.');
  return { s: session, overlay };
}

/** IPC for the picker (src/preload/selectmediasource.ts) and the overlay (src/preload/screenarea.ts). */
export function registerScreenPickerIpc(): void {
  ipcMain.handle('select-screen-or-window', async () => (await openPicker('whole')).sourceId);
  ipcMain.handle('select-screen-area', () => openPicker('area'));
  ipcMain.handle('get-media-sources', (e) => listSources(pickerSessionFor(e)));
  ipcMain.handle('source-selected', (e, id: string) => {
    finish(pickerSessionFor(e), { sourceId: id, area: null });
  });
  ipcMain.handle('screen-portion-selected', (e, id: string) => {
    openOverlay(pickerSessionFor(e), id);
  });
  ipcMain.handle('screen-area-info', (e): ScreenAreaOverlayInfo => {
    overlaySessionFor(e);
    return { minSideDip: MIN_AREA_SIDE_DIP };
  });
  ipcMain.handle('screen-area-share', async (e, drag: Rect): Promise<boolean> => {
    const { s, overlay } = overlaySessionFor(e);
    const area = dragToShareArea(drag, overlay.window.getContentBounds(), overlay.displayBounds);
    if (!area) return false;
    s.overlay = null;
    await closeOverlayAndWait(overlay);
    finish(s, { sourceId: overlay.sourceId, area });
    return true;
  });
  ipcMain.handle('screen-area-cancel', (e) => {
    overlaySessionFor(e).overlay.window.close();
  });
}
