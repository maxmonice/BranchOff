import { describe, expect, it } from 'vitest';
import { conversationIdOf, conversationUrlOf } from './url';

describe('conversationUrlOf', () => {
  it('strips query and hash', () => {
    expect(conversationUrlOf('https://chatgpt.com/c/abc-123?model=x#top')).toBe('https://chatgpt.com/c/abc-123');
  });
  it('accepts project/GPT-scoped conversations', () => {
    expect(conversationUrlOf('https://chatgpt.com/g/g-xyz/c/abc')).toBe('https://chatgpt.com/g/g-xyz/c/abc');
  });
  it('rejects the home page, other hosts and garbage', () => {
    expect(conversationUrlOf('https://chatgpt.com/')).toBeNull();
    expect(conversationUrlOf('https://example.com/c/abc')).toBeNull();
    expect(conversationUrlOf('nonsense')).toBeNull();
    expect(conversationUrlOf(undefined)).toBeNull();
  });
});

describe('conversationIdOf', () => {
  it('returns the id after /c/', () => {
    expect(conversationIdOf('https://chatgpt.com/c/abc-123?x=1')).toBe('abc-123');
    expect(conversationIdOf('https://chatgpt.com/g/g-xyz/c/abc')).toBe('abc');
    expect(conversationIdOf('https://chatgpt.com/')).toBeNull();
  });
});
