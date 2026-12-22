// What a permission request from a renderer asks to capture.
//
// Camera and microphone requests arrive as the `media` permission, with
// `mediaTypes` naming the devices. Screen, window and tab capture arrives as
// `display-capture`; its `mediaTypes` names display video and display audio,
// not the camera or the microphone. A `media` request with no `mediaTypes`
// cannot be told apart, so it counts as camera, microphone and screen.

export interface MediaPermissionRequest {
  camera: boolean;
  microphone: boolean;
  screen: boolean;
}

/** The capture a permission request asks for, or undefined for a non-media permission. */
export function classifyMediaPermission(
  permission: string,
  mediaTypes: ReadonlyArray<string> | undefined,
): MediaPermissionRequest | undefined {
  if (permission === 'display-capture') {
    return { camera: false, microphone: false, screen: true };
  }
  if (permission !== 'media') return undefined;
  if (!mediaTypes || mediaTypes.length === 0) {
    return { camera: true, microphone: true, screen: true };
  }
  return {
    camera: mediaTypes.includes('video'),
    microphone: mediaTypes.includes('audio'),
    screen: false,
  };
}

/** The text of the dialog that asks the user to allow a Tool's media request. */
export function mediaPermissionMessage(req: MediaPermissionRequest): string {
  if (req.screen && (req.camera || req.microphone)) {
    return 'A Tool wants to access either or all of the following:\n* camera\n* microphone\n* screen share';
  }
  if (req.screen) return 'A Tool wants to share your screen.';
  return `A Tool wants to access the following:${req.camera ? '\n* camera' : ''}${
    req.microphone ? '\n* microphone' : ''
  }`;
}
