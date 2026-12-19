import { describe, it, expect } from 'vitest';
import { Value } from '@sinclair/typebox/value';
import { AppletToParentRequest } from './validationSchemas';

describe('AppletToParentRequest schema: service-call', () => {
  it('accepts a call with and without arguments', () => {
    expect(
      Value.Check(AppletToParentRequest, {
        type: 'service-call',
        service: 'audio-sources',
        op: 'request',
      }),
    ).toBe(true);
    expect(
      Value.Check(AppletToParentRequest, {
        type: 'service-call',
        service: 'asr',
        op: 'open-session',
        args: { language: 'en' },
      }),
    ).toBe(true);
  });

  it('rejects extra properties, so a frame cannot claim a caller identity', () => {
    expect(
      Value.Check(AppletToParentRequest, {
        type: 'service-call',
        service: 'asr',
        op: 'status',
        caller: { kind: 'moss' },
      }),
    ).toBe(false);
  });

  it('rejects the removed request-audio-sources request', () => {
    expect(Value.Check(AppletToParentRequest, { type: 'request-audio-sources' })).toBe(false);
  });
});

describe('AppletToParentRequest schema: user-select-screen-area', () => {
  it('accepts the bare request', () => {
    expect(Value.Check(AppletToParentRequest, { type: 'user-select-screen-area' })).toBe(true);
  });

  it('rejects extra properties', () => {
    expect(Value.Check(AppletToParentRequest, { type: 'user-select-screen-area', id: 'x' })).toBe(
      false,
    );
  });
});
