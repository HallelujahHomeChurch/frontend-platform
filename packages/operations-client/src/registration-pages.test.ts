import {expect, it, vi} from 'vitest';
import {createOperationsClient, createPublicRegistrationClient} from './client.js';

const link = 'a9a904a6-078b-4927-94de-918895ce7389';
const baseUrl = 'https://www.example.test';
const pages = '/api/operations/registrations/pages';

it('isolates public information from cookies, tokens, redirects and referrers, including raw GET', async () => {
  const paths: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const req = input instanceof Request && !init ? input : new Request(input, init);
    expect(req.credentials).toBe('omit');
    expect(req.cache).toBe('no-store');
    expect(req.redirect).toBe('error');
    expect(req.referrerPolicy).toBe('no-referrer');
    expect(req.headers.has('authorization')).toBe(false);
    expect(req.headers.has('cookie')).toBe(false);
    paths.push(req.url);
    return Response.json({rows: []});
  };
  const client = createPublicRegistrationClient({baseUrl, fetcher});
  await client.list();
  await client.home();
  await client.page(link);
  await expect(client.page('../private')).rejects.toMatchObject({status: 400});
  const forbidden = vi.fn(async () => { throw new Error('no session'); });
  const auth = createOperationsClient({baseUrl, fetcher, getAccessToken: forbidden, refreshAfterUnauthorized: forbidden});
  await auth.raw.GET('/api/operations/registrations/pages', {headers: {Authorization: 'never', Cookie: 'never'}});
  expect(forbidden).not.toHaveBeenCalled();
  expect(paths).toEqual(['', '/home', '/' + link, ''].map(p => baseUrl + pages + p));
});

it('never retries a denied page', async () => {
  const fetcher = vi.fn(async () => Response.json({}, {status: 401}));
  await expect(createPublicRegistrationClient({baseUrl,fetcher}).page(link)).rejects.toMatchObject({status: 401});
  expect(fetcher).toHaveBeenCalledTimes(1);
});
