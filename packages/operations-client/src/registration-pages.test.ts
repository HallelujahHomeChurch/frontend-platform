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

it.each([baseUrl,baseUrl+':443','https://WWW.example.test/'])('keeps guest credentials in the POST body without login or retries on %s', async (url) => {
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const req = input instanceof Request ? input : new Request(input);
    expect(req.method).toBe('POST');
    expect(req.credentials).toBe('omit');
    expect(req.cache).toBe('no-store');
    expect(req.referrerPolicy).toBe('no-referrer');
    expect(req.redirect).toBe('error');
    expect(req.headers.has('authorization')).toBe(false);
    expect(req.headers.has('cookie')).toBe(false);
    expect(req.url).toBe(baseUrl + '/api/operations/registrations/guest');
    expect(await req.json()).toEqual({action:'form',link});
    return Response.json({}, {status:401});
  });
  const forbidden = vi.fn(async () => { throw new Error('no token'); });
  const auth = createOperationsClient({baseUrl:url,fetcher,getAccessToken:forbidden,refreshAfterUnauthorized:forbidden});
  await auth.raw.POST('/api/operations/registrations/guest',{body:{action:'form',link},headers:{Authorization:'unused',Cookie:'unused'}});
  await expect(createPublicRegistrationClient({baseUrl:url,fetcher}).guest({action:'form',link})).rejects.toMatchObject({status:401});
  expect(forbidden).not.toHaveBeenCalled();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it.each(['?hidden', '#fragment', '?', '#'])('rejects ambiguous base URL %s', suffix => {
  expect(() => createPublicRegistrationClient({baseUrl: baseUrl + suffix})).toThrow();
});

it.each(['https://elsewhere.example.test', baseUrl + '/other'])('rejects a changed guest destination before authentication %s', async override => {
  const forbidden = vi.fn(async () => { throw new Error('no session'); });
  const client = createOperationsClient({baseUrl,getAccessToken:forbidden,refreshAfterUnauthorized:forbidden,fetcher:forbidden});
  await expect(client.raw.POST('/api/operations/registrations/guest',{baseUrl:override,body:{action:'form',link}})).rejects.toMatchObject({status:400});
  expect(forbidden).not.toHaveBeenCalled();
});
