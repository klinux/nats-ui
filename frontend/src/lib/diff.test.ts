import { describe, expect, it } from 'vitest';

import { diffLines, formatForDiff } from './diff';

describe('diffLines', () => {
  it('marks kept, removed and added lines in order', () => {
    expect(diffLines('a\nb\nc', 'a\nc\nd')).toEqual([
      { kind: 'same', text: 'a' },
      { kind: 'del', text: 'b' },
      { kind: 'same', text: 'c' },
      { kind: 'add', text: 'd' },
    ]);
  });

  it('handles empty sides', () => {
    expect(diffLines('', 'x')).toEqual([{ kind: 'add', text: 'x' }]);
    expect(diffLines('x', '')).toEqual([{ kind: 'del', text: 'x' }]);
    expect(diffLines('', '')).toEqual([]);
  });

  it('reports identical values as all kept', () => {
    expect(diffLines('same', 'same')).toEqual([{ kind: 'same', text: 'same' }]);
  });
});

describe('formatForDiff', () => {
  it('pretty-prints JSON so a diff shows the field that changed', () => {
    expect(formatForDiff('{"a":1,"b":2}')).toBe('{\n  "a": 1,\n  "b": 2\n}');
  });

  it('leaves anything else as it is', () => {
    expect(formatForDiff('on')).toBe('on');
    expect(formatForDiff('{broken')).toBe('{broken');
  });
});
