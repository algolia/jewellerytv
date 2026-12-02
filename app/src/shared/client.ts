import { liteClient as algoliasearch } from 'algoliasearch/lite';
import type { SearchClient } from 'instantsearch.js';
const appId=import.meta.env.VITE_ALGOLIA_APP_ID;
const apiKey=import.meta.env.VITE_ALGOLIA_SEARCH_API_KEY;
if(!appId||!apiKey)throw new Error('Missing VITE_ALGOLIA_APP_ID and/or VITE_ALGOLIA_SEARCH_API_KEY. The storefront queries Algolia directly, so both must be set at build time (search-only key).');
const client=algoliasearch(appId,apiKey);
// The demo storefront must not feed Algolia analytics or A/B tests.
const offByPolicy={analytics:false,clickAnalytics:false,enableABTest:false};
export const searchClient:SearchClient={
 ...client,
 search:requests=>client.search(requests.map(request=>({...request,params:{...request.params,...offByPolicy}}))),
};

/** Fetches one `prod_catalog` record by objectID. Throws a shopper-readable error on 404 or failure. */
export async function getProductRecord(
  objectID: string,
  options: { signal?: AbortSignal } = {},
): Promise<Record<string, unknown>> {
  const id = encodeURIComponent(objectID);
  const response = await fetch(`https://${appId}-dsn.algolia.net/1/indexes/prod_catalog/${id}`, {
    headers: { 'x-algolia-application-id': appId, 'x-algolia-api-key': apiKey },
    signal: options.signal,
  });
  if (response.status === 404) throw new Error('This item is no longer in the catalogue.');
  if (!response.ok) throw new Error('Product information could not be loaded.');
  return (await response.json()) as Record<string, unknown>;
}
