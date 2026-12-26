import { describe, expect, it } from 'vitest';
import { composeConductorEnv } from './conductorEnv';

describe('composeConductorEnv', () => {
  it('sets RUST_BACKTRACE to 0, so that a panic message reaches the log', () => {
    expect(composeConductorEnv({ parentEnv: {} }).RUST_BACKTRACE).toBe('0');
  });

  it('keeps the RUST_BACKTRACE value of the parent environment', () => {
    expect(composeConductorEnv({ parentEnv: { RUST_BACKTRACE: '1' } }).RUST_BACKTRACE).toBe('1');
  });

  it('uses the given log filters instead of the defaults', () => {
    const env = composeConductorEnv({ parentEnv: {}, rustLog: 'debug', wasmLog: 'info' });
    expect(env.RUST_LOG).toBe('debug');
    expect(env.WASM_LOG).toBe('info');
    expect(composeConductorEnv({ parentEnv: {} }).WASM_LOG).toBe('warn');
  });

  it('forwards only the known variables of the parent environment', () => {
    const env = composeConductorEnv({
      parentEnv: { HOME: '/home/a', PATH: '/bin', _RJEM_MALLOC_CONF: 'prof:true', SECRET: 'x' },
    });
    expect(env).toMatchObject({ HOME: '/home/a', PATH: '/bin', _RJEM_MALLOC_CONF: 'prof:true' });
    expect(env).not.toHaveProperty('SECRET');
  });
});
