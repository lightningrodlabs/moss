import { describe, expect, it } from 'vitest';

import { formToConfig, relayFormProblem, type RelayForm } from './relay-form-state';

const form = (over: Partial<RelayForm> = {}): RelayForm => ({
  brokerUrl: 'https://b.example',
  groupId: 'g1',
  token: 't',
  label: '',
  ...over,
});

describe('relayFormProblem', () => {
  it('accepts a valid form', () => {
    expect(relayFormProblem(form(), false)).toBeUndefined();
  });

  it('rejects a broker address that is plain http', () => {
    expect(relayFormProblem(form({ brokerUrl: 'http://b.example' }), false)).toBe('url');
  });

  it('rejects a broker address that is not a URL', () => {
    expect(relayFormProblem(form({ brokerUrl: 'not a url' }), false)).toBe('url');
  });

  it('rejects an empty group ID', () => {
    expect(relayFormProblem(form({ groupId: '  ' }), false)).toBe('group');
  });

  it('rejects an empty token', () => {
    expect(relayFormProblem(form({ token: '' }), false)).toBe('token');
  });

  it('accepts a local http broker only in dev mode', () => {
    const local = form({ brokerUrl: 'http://localhost:8787' });
    expect(relayFormProblem(local, false)).toBe('url');
    expect(relayFormProblem(local, true)).toBeUndefined();
  });
});

describe('formToConfig', () => {
  it('trims the fields and leaves out an empty name', () => {
    expect(
      formToConfig(form({ brokerUrl: ' https://b.example ', groupId: ' g1 ', token: ' t ' })),
    ).toEqual({ version: 1, brokerUrl: 'https://b.example', groupId: 'g1', token: 't' });
  });

  it('keeps a name', () => {
    expect(formToConfig(form({ label: ' Our relay ' })).label).toBe('Our relay');
  });
});
