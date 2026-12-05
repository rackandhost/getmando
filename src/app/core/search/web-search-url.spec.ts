import { buildWebSearchUrl } from './web-search-url';

import { DEFAULT_DASHBOARD_SEARCH_ENGINES, SearchEngine } from '../models/dashboard.models';

describe('buildWebSearchUrl', () => {
  const engine = (id: string): SearchEngine => {
    const found = DEFAULT_DASHBOARD_SEARCH_ENGINES.find((candidate) => candidate.id === id);
    if (!found) throw new Error(`Unknown engine ${id}`);
    return found;
  };

  it('replaces {query} with the encoded query', () => {
    expect(buildWebSearchUrl(engine('google'), 'home assistant')).toBe(
      'https://www.google.com/search?q=home%20assistant',
    );
  });

  it('encodes characters that would otherwise change the URL', () => {
    expect(buildWebSearchUrl(engine('google'), 'a&b#c%d')).toBe(
      'https://www.google.com/search?q=a%26b%23c%25d',
    );
  });

  it('trims the query before encoding', () => {
    expect(buildWebSearchUrl(engine('startpage'), '  media  ')).toBe(
      'https://www.startpage.com/sp/search?q=media',
    );
  });

  it('follows each engine template', () => {
    expect(buildWebSearchUrl(engine('youtube'), 'lofi beats')).toBe(
      'https://www.youtube.com/results?search_query=lofi%20beats',
    );
    expect(buildWebSearchUrl(engine('duckduckgo'), 'plex')).toBe('https://duckduckgo.com/?q=plex');
  });
});
