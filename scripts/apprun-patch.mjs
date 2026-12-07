/**
 * Rewrites the AppRun launcher that electron-builder puts in the AppImage.
 *
 * - The library path must keep the inherited LD_LIBRARY_PATH only when it is
 *   set. An empty entry in LD_LIBRARY_PATH makes the dynamic linker search the
 *   current working directory, so a shared library placed next to where the
 *   AppImage is launched could be loaded (GHSA-7g7r-gx96-252g). electron-builder
 *   26.15.0 and later emit the safe form; the patch requires it.
 * - Electron starts with the SUID sandbox disabled on every exec line (with
 *   and without launch arguments), because an AppImage is mounted nosuid and
 *   cannot carry a setuid chrome-sandbox.
 *
 * Each required line and each replacement must match, so a changed AppRun
 * template fails the build instead of shipping an unpatched launcher.
 */
const REQUIRED = [
  'export LD_LIBRARY_PATH="${APPDIR}/usr/lib${LD_LIBRARY_PATH:+:${LD_LIBRARY_PATH}}"',
];

const REPLACEMENTS = [['exec "$BIN"', 'ELECTRON_DISABLE_SANDBOX=1 exec "$BIN"']];

export function patchAppRun(script) {
  for (const line of REQUIRED) {
    if (!script.includes(line)) {
      throw new Error(`AppRun does not contain the expected line: ${line}`);
    }
  }
  let out = script;
  for (const [from, to] of REPLACEMENTS) {
    if (!out.includes(from)) {
      throw new Error(`AppRun does not contain the expected line: ${from}`);
    }
    out = out.split(from).join(to);
  }
  return out;
}
