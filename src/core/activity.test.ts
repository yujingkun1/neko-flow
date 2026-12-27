import { describe, expect, it } from 'vitest';
import { extractSiteDomain } from './activity';

describe('extractSiteDomain', () => {
  it('keeps only the hostname from a browser title containing a URL', () => {
    expect(extractSiteDomain('Docs — https://www.Example.com/path?q=secret', 'Google Chrome')).toBe('example.com');
  });

  it('rejects non-browser apps and titles without a hostname', () => {
    expect(extractSiteDomain('example.com - Terminal', 'Terminal')).toBeUndefined();
    expect(extractSiteDomain('A document - Google Chrome', 'Google Chrome')).toBeUndefined();
  });
});
