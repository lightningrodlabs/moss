/**
 * The environment of the Holochain conductor process.
 */

const DEFAULT_RUST_LOG = [
  'warn',
  // this thrashes on startup
  'wasmer_compiler_cranelift=error',
  // this gives a bunch of warnings about how long db accesses are taking, tmi
  'holochain_sqlite::db::access=error',
  // this gives a lot of "search_and_discover_peer_connect: no peers found, retrying after delay" messages on INFO
  'kitsune_p2p::spawn::actor::discover=error',
].join(',');

/** Variables that the conductor takes over from the Moss process, if they are set there. */
const FORWARDED_VARIABLES = [
  'HOME',
  'PATH',
  // Jemalloc profiling. tikv-jemallocator uses the _RJEM_ prefix for jemalloc
  // symbols, so the variable is _RJEM_MALLOC_CONF (not MALLOC_CONF).
  '_RJEM_MALLOC_CONF',
];

export type ConductorEnvOptions = {
  parentEnv: Record<string, string | undefined>;
  rustLog?: string;
  wasmLog?: string;
};

export function composeConductorEnv({
  parentEnv,
  rustLog,
  wasmLog,
}: ConductorEnvOptions): Record<string, string> {
  const env: Record<string, string> = {
    RUST_LOG: rustLog || DEFAULT_RUST_LOG,
    WASM_LOG: wasmLog || 'warn',
    NO_COLOR: '1',
    // The conductor replaces a panic message with a generic "had a problem and
    // crashed" text unless this variable is set, whatever its value. '0' puts the
    // real message in the Moss log and leaves stack traces off.
    RUST_BACKTRACE: parentEnv.RUST_BACKTRACE || '0',
  };
  for (const name of FORWARDED_VARIABLES) {
    const value = parentEnv[name];
    if (value) env[name] = value;
  }
  return env;
}
