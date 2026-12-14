import { describe, expect, it } from 'vitest';
import { MAX_CLOCK_DIFFERENCE_MS, MAX_RECEIVED_CHARACTERS, parsePayload } from './foyer-payload.js';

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

  it('rejects a message from the far future, which would always sort last', () => {
    const now = 1_700_000_000_000;
    const at = (created: number) =>
      parsePayload(JSON.stringify({ type: 'Msg', created, text: 'hi' }), now);
    // Clocks of members differ, so some difference must be accepted.
    expect(at(now + MAX_CLOCK_DIFFERENCE_MS)).toBeDefined();
    expect(at(now + MAX_CLOCK_DIFFERENCE_MS + 1)).toBeUndefined();
  });

  it('shortens a text that no current Moss would send', () => {
    const received = (length: number) =>
      (parse({ type: 'Msg', created: 1, text: 'x'.repeat(length) }) as { text: string }).text;
    expect(received(MAX_RECEIVED_CHARACTERS)).toBe('x'.repeat(MAX_RECEIVED_CHARACTERS));
    expect(received(MAX_RECEIVED_CHARACTERS + 1)).toBe(`${'x'.repeat(MAX_RECEIVED_CHARACTERS)}…`);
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
