import { SearchEngine } from '../models/dashboard.models';

/**
 * Build the destination of a "Search the web" row.
 * @param engine - Search engine whose `searchUrl` holds a `{query}` placeholder
 * @param query - Raw query; it is trimmed and URI-encoded
 * @returns Absolute URL of the engine's results page
 */
export function buildWebSearchUrl(engine: Pick<SearchEngine, 'searchUrl'>, query: string): string {
  return engine.searchUrl.replace('{query}', encodeURIComponent(query.trim()));
}
