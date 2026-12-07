import { describe, expect, it } from 'vitest';
import { patchAppRun } from './apprun-patch.mjs';

const APP_RUN = [
  '#!/bin/bash',
  'export LD_LIBRARY_PATH="${APPDIR}/usr/lib:${LD_LIBRARY_PATH}"',
  '    LD_LIBRARY_PATH="" zenity --error --text "${1}" 2>/dev/null',
  '    if [ $NUMBER_OF_ARGS -eq 0 ] ; then',
  '      exec "$BIN"',
  '    else',
  '      exec "$BIN" "${args[@]}"',
  '    fi',
  '',
].join('\n');

describe('patchAppRun', () => {
  it('appends the inherited LD_LIBRARY_PATH only when it is set, so an empty entry cannot add the working directory', () => {
    const out = patchAppRun(APP_RUN);
    expect(out).toContain(
      'export LD_LIBRARY_PATH="${APPDIR}/usr/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"',
    );
    expect(out).not.toContain('usr/lib:${LD_LIBRARY_PATH}');
  });

  it('starts Electron with the sandbox disabled with and without launch arguments', () => {
    const out = patchAppRun(APP_RUN);
    expect(out).toContain('      ELECTRON_DISABLE_SANDBOX=1 exec "$BIN"\n');
    expect(out).toContain('      ELECTRON_DISABLE_SANDBOX=1 exec "$BIN" "${args[@]}"');
  });

  it('leaves the dialog helpers that clear LD_LIBRARY_PATH unchanged', () => {
    expect(patchAppRun(APP_RUN)).toContain('LD_LIBRARY_PATH="" zenity');
  });

  it('throws when an expected line is missing, so a changed AppRun template fails the build', () => {
    expect(() => patchAppRun('exec "$BIN"\n')).toThrow(/LD_LIBRARY_PATH/);
    expect(() =>
      patchAppRun('export LD_LIBRARY_PATH="${APPDIR}/usr/lib:${LD_LIBRARY_PATH}"\n'),
    ).toThrow(/exec/);
  });
});
