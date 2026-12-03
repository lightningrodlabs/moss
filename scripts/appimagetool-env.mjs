/**
 * The environment for running appimagetool. appimagetool passes its own
 * mksquashfs options, and mksquashfs refuses to run when SOURCE_DATE_EPOCH is
 * also set (nix shells set it).
 * @param {NodeJS.ProcessEnv} env
 * @returns {NodeJS.ProcessEnv}
 */
export function appimagetoolEnv(env) {
  const { SOURCE_DATE_EPOCH: _ignored, ...rest } = env;
  return rest;
}
