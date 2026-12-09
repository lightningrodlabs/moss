// Preload for the screen area overlay (src/main/screenPicker.ts).
import { contextBridge, ipcRenderer } from 'electron';

type Rect = { x: number; y: number; width: number; height: number };

contextBridge.exposeInMainWorld('electronAPI', {
  overlayInfo: () => ipcRenderer.invoke('screen-area-info'),
  share: (drag: Rect) => ipcRenderer.invoke('screen-area-share', drag),
  cancel: () => ipcRenderer.invoke('screen-area-cancel'),
});
