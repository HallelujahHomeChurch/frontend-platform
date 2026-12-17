import {describe, expect, it, vi} from 'vitest';
import {createOperationsClient} from './client.js';

const eventId = 'e95523c4-b227-4805-923f-aa4e6270fca0';
const previewId = '640005ec-ab55-4f95-9de5-694645d1b7f5';
const eventVersion = '1e15a18c-9fb8-450f-8d31-421b52ab4451';
const notice = {
  contextVersion: 'ctx',
  eventVersion,
  operationId: '07886a04-9b6d-4736-8685-e2d47e5b7083',
  selectionVersion: '294e57a0-8903-4ef7-87b8-4a7cda281b48',
  purpose: 'outstanding',
  channel: 'inbox',
  contentVersion: '697d951d-f1ab-4465-9ffb-83c93f9c64c7',
  scheduledAt: '2027-01-01T00:00:00Z'
} as const;
const confirmation = {...notice, operationId: '85807159-c185-45e1-8589-85002af03c10'};
function fixture(codes: number[] = []) {
  const calls: Request[] = [];
  const refresh = vi.fn(async () => 'renewed');
  const client = createOperationsClient({
    baseUrl: '/gateway',
    getAccessToken: async () => 'initial',
    refreshAfterUnauthorized: refresh,
    fetcher: async (input) => {
      const req = new Request(input);
      calls.push(req);
      const code = codes.shift() ?? 200;
      return code === 200
        ? Response.json({previewId, queued: false})
        : Response.json({error_code: 'registration_expired'}, {status: code});
    }
  });
  return {calls, refresh, client};
}

describe('native registration', () => {
  it('pins the original selection through preview, recipient lookup and confirmation', async () => {
    const {calls, client, refresh} = fixture([401, 200, 200, 200]);
    await client.previewRegistrationNotice(eventId, notice);
    await client.reviewRegistrationNoticeRecipients(eventId, previewId, notice);
    await client.confirmRegistrationNotice(eventId, previewId, confirmation);
    expect(refresh).toHaveBeenCalledTimes(1);
    const base = '/gateway/api/admin/operations/registrations/events/' + eventId + '/notice-previews';
    expect(calls.map((r) => new URL(r.url).pathname)).toEqual([
      base,
      base,
      base + '/' + previewId + '/recipients',
      base + '/' + previewId + '/confirm'
    ]);
    for (const r of calls) {
      expect(r.method).toBe('POST');
      expect(new URL(r.url).search).toBe('');
      expect(r.cache).toBe('no-store');
      expect(r.redirect).toBe('error');
      expect(r.headers.has('X-HHC-Scopes')).toBe(false);
      expect(await r.json()).toEqual(r.url.endsWith('/confirm') ? confirmation : notice);
    }
    expect(calls[1].headers.get('authorization')).toBe('Bearer renewed');
  });
  it('keeps search and the pass in a protected body and propagates cancellation', async () => {
    const {calls, client} = fixture();
    const query = {eventVersion, contextVersion: 'current', search: '合成', status: 'all', page: 1, pageSize: 10} as const;
    const controller = new AbortController();
    await client.queryRegistrationRoster(eventId, query, controller.signal);
    controller.abort();
    expect(calls[0].signal.aborted).toBe(true);
    expect(await calls[0].json()).toEqual(query);
    expect(new URL(calls[0].url).search).toBe('');
    await client.issueMyRegistrationPass(eventId, {eventVersion, subjectId: previewId});
    expect(new URL(calls[1].url).pathname).toBe('/gateway/api/operations/me/registrations/events/' + eventId + '/pass');
    expect(calls[1].headers.get('authorization')).toBe('Bearer initial');
  });
  it.each([403, 409, 410, 503])('does not retry or expand an expired selection on %d', async (status) => {
    const {calls, client} = fixture([status]);
    await expect(client.confirmRegistrationNotice(eventId, previewId, confirmation)).rejects.toMatchObject({
      status,
      code: 'registration_expired'
    });
    expect(calls).toHaveLength(1);
  });
  it('rejects invalid path keys before issuing a request', async () => {
    const {client, calls} = fixture();
    await expect(client.previewRegistrationNotice('..', notice)).rejects.toMatchObject({status: 400});
    await expect(client.confirmRegistrationNotice(eventId, '', notice)).rejects.toMatchObject({status: 400});
    expect(calls).toHaveLength(0);
  });
});
