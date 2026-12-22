import { describe, expect, it } from 'vitest';
import { classifyMediaPermission, mediaPermissionMessage } from './mediaPermission';

describe('classifyMediaPermission', () => {
  it('reads a camera and microphone request from mediaTypes', () => {
    expect(classifyMediaPermission('media', ['video', 'audio'])).toEqual({
      camera: true,
      microphone: true,
      screen: false,
    });
    expect(classifyMediaPermission('media', ['audio'])).toEqual({
      camera: false,
      microphone: true,
      screen: false,
    });
  });

  it('treats a media request without mediaTypes as possibly anything', () => {
    const all = { camera: true, microphone: true, screen: true };
    expect(classifyMediaPermission('media', [])).toEqual(all);
    expect(classifyMediaPermission('media', undefined)).toEqual(all);
  });

  it('treats display-capture as screen sharing only, whatever its mediaTypes', () => {
    const screenOnly = { camera: false, microphone: false, screen: true };
    expect(classifyMediaPermission('display-capture', ['video'])).toEqual(screenOnly);
    expect(classifyMediaPermission('display-capture', ['video', 'audio'])).toEqual(screenOnly);
    expect(classifyMediaPermission('display-capture', undefined)).toEqual(screenOnly);
  });

  it('ignores other permissions', () => {
    expect(classifyMediaPermission('notifications', undefined)).toBeUndefined();
    expect(classifyMediaPermission('clipboard-sanitized-write', undefined)).toBeUndefined();
  });
});

describe('mediaPermissionMessage', () => {
  it('lists the devices asked for', () => {
    expect(mediaPermissionMessage({ camera: true, microphone: true, screen: false })).toBe(
      'A Tool wants to access the following:\n* camera\n* microphone',
    );
  });

  it('names screen sharing alone for a display-capture request', () => {
    expect(mediaPermissionMessage({ camera: false, microphone: false, screen: true })).toBe(
      'A Tool wants to share your screen.',
    );
  });

  it('lists all three when the request could be any of them', () => {
    expect(mediaPermissionMessage({ camera: true, microphone: true, screen: true })).toBe(
      'A Tool wants to access either or all of the following:\n* camera\n* microphone\n* screen share',
    );
  });
});
