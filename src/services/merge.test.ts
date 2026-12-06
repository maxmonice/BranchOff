import { describe, expect, it } from 'vitest';
import { composeMerge } from './merge';

describe('composeMerge', () => {
  it('names the source branch and labels each message in order', () => {
    expect(
      composeMerge('Pricing', [
        { role: 'user', text: 'Q?' },
        { role: 'assistant', text: 'A.' },
      ]),
    ).toBe('From BranchOff branch “Pricing”:\n\nYou: Q?\n\nAssistant: A.');
  });

  it('returns just the reference line when nothing is selected', () => {
    expect(composeMerge('Empty', [])).toBe('From BranchOff branch “Empty”:');
  });
});
