import { describe, expect, it } from 'vitest';
import { patchAppRun } from './apprun-patch.mjs';

const SAFE_LD = 'export LD_LIBRARY_PATH="${APPDIR}/usr/lib${LD_LIBRARY_PATH:+:${LD_LIBRARY_PATH}}"';

// Excerpt of the AppRun that electron-builder 26 generates.
const APP_RUN = [
  '#!/usr/bin/env bash',
  SAFE_LD,
  '    LD_LIBRARY_PATH="" zenity --error --text "${1}" 2>/dev/null',
  '    if [ $NUMBER_OF_ARGS -eq 0 ] ; then',
  '      exec "$BIN" "${NO_SANDBOX[@]}"',
  '    else',
  '      exec "$BIN" "${NO_SANDBOX[@]}" "${args[@]}"',
  '    fi',
  '',
].join('\n');

describe('patchAppRun', () => {
  it('keeps the library path that appends the inherited LD_LIBRARY_PATH only when it is set', () => {
    expect(patchAppRun(APP_RUN)).toContain(SAFE_LD);
  });

  it('starts Electron with the sandbox disabled with and without launch arguments', () => {
    const out = patchAppRun(APP_RUN);
    expect(out).toContain('      ELECTRON_DISABLE_SANDBOX=1 exec "$BIN" "${NO_SANDBOX[@]}"\n');
    expect(out).toContain(
      '      ELECTRON_DISABLE_SANDBOX=1 exec "$BIN" "${NO_SANDBOX[@]}" "${args[@]}"',
    );
  });

  it('leaves the dialog helpers that clear LD_LIBRARY_PATH unchanged', () => {
    expect(patchAppRun(APP_RUN)).toContain('LD_LIBRARY_PATH="" zenity');
  });

  it('throws when the AppRun appends LD_LIBRARY_PATH unconditionally, so the working directory cannot reach the library path', () => {
    expect(() =>
      patchAppRun('export LD_LIBRARY_PATH="${APPDIR}/usr/lib:${LD_LIBRARY_PATH}"\nexec "$BIN"\n'),
    ).toThrow(/LD_LIBRARY_PATH/);
  });

  it('throws when the exec line is missing, so a changed AppRun template fails the build', () => {
    expect(() => patchAppRun(`${SAFE_LD}\n`)).toThrow(/exec/);
  });
});
