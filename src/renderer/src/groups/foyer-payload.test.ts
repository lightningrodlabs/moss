import { describe, expect, it } from 'vitest';
import { parsePayload } from './foyer-payload.js';

const parse = (value: unknown) => parsePayload(JSON.stringify(value));

describe('parsePayload', () => {
  it('accepts what a Moss sends', () => {
    expect(parse({ type: 'Msg', created: 5, text: 'hi' })).toEqual({
      type: 'Msg',
      created: 5,
      text: 'hi',
    });
    expect(parse({ type: 'Ack', created: 5 })).toEqual({ type: 'Ack', created: 5 });
    expect(parse({ type: 'Ping', created: 5 })).toEqual({ type: 'Ping', created: 5 });
  });

  it('rejects a message whose text or time has the wrong type', () => {
    expect(parse({ type: 'Msg', created: 1, text: 5 })).toBeUndefined();
    expect(parse({ type: 'Msg', created: 1 })).toBeUndefined();
    for (const created of ['x1', 1.5, null, undefined]) {
      expect(parse({ type: 'Msg', created, text: 'hi' })).toBeUndefined();
      expect(parse({ type: 'Ack', created })).toBeUndefined();
    }
  });

  it('rejects an unknown type and content that is not JSON', () => {
    expect(parse({ type: 'Other', created: 1 })).toBeUndefined();
    expect(parse(null)).toBeUndefined();
    expect(parsePayload('{')).toBeUndefined();
  });

  it('keeps the text of a message with a malformed attachment', () => {
    expect(parse({ type: 'Msg', created: 1, text: 'a', attachment: { kind: 'x' } })).toEqual({
      type: 'Msg',
      created: 1,
      text: 'a',
    });
  });
});
