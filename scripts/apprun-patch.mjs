/**
 * Rewrites the AppRun launcher that electron-builder puts in the AppImage.
 *
 * - The library path keeps the inherited LD_LIBRARY_PATH only when it is set.
 *   An empty entry in LD_LIBRARY_PATH makes the dynamic linker search the
 *   current working directory, so a shared library placed next to where the
 *   AppImage is launched could be loaded (GHSA for app-builder-lib < 26.15.0).
 * - Electron starts with the SUID sandbox disabled on every exec line (with
 *   and without launch arguments), because an AppImage is mounted nosuid and
 *   cannot carry a setuid chrome-sandbox.
 *
 * Each replacement must match, so a changed AppRun template fails the build
 * instead of shipping an unpatched launcher.
 */
const REPLACEMENTS = [
  [
    'export LD_LIBRARY_PATH="${APPDIR}/usr/lib:${LD_LIBRARY_PATH}"',
    'export LD_LIBRARY_PATH="${APPDIR}/usr/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"',
  ],
  ['exec "$BIN"', 'ELECTRON_DISABLE_SANDBOX=1 exec "$BIN"'],
];

export function patchAppRun(script) {
  let out = script;
  for (const [from, to] of REPLACEMENTS) {
    if (!out.includes(from)) {
      throw new Error(`AppRun does not contain the expected line: ${from}`);
    }
    out = out.split(from).join(to);
  }
  return out;
}
