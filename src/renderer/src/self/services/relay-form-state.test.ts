import { describe, expect, it } from 'vitest';

import { configToForm, formToConfig, relayFormProblem, type RelayForm } from './relay-form-state';

const DNA = 'uhC0kDnaHashOfTheGroup';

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

  it('accepts an empty group ID, which means the group own ID', () => {
    expect(relayFormProblem(form({ groupId: '  ' }), false)).toBeUndefined();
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
      formToConfig(form({ brokerUrl: ' https://b.example ', groupId: ' g1 ', token: ' t ' }), DNA),
    ).toEqual({ version: 1, brokerUrl: 'https://b.example', groupId: 'g1', token: 't' });
  });

  it('keeps a name', () => {
    expect(formToConfig(form({ label: ' Our relay ' }), DNA).label).toBe('Our relay');
  });

  it('uses the group DNA hash when the group ID is empty', () => {
    expect(formToConfig(form({ groupId: ' ' }), DNA).groupId).toBe(DNA);
  });
});

describe('configToForm', () => {
  it('leaves the group ID empty when it is the group DNA hash', () => {
    const config = formToConfig(form({ groupId: '' }), DNA);
    expect(configToForm(config, DNA).groupId).toBe('');
  });

  it('shows a group ID that the broker operator chose', () => {
    expect(configToForm(formToConfig(form(), DNA), DNA).groupId).toBe('g1');
  });
});
