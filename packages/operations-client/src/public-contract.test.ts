import {describe, expect, it} from 'vitest';
import type {components, paths} from './generated.js';
import {createOperationsClient} from './client.js';

describe('producer public contract', () => {
  it('carries the visitor proof without account credentials or a refresh on rejection', async () => {
    const proof = 'x'.repeat(43);
    const client = createOperationsClient({
      baseUrl: '/gateway',
      getAccessToken: async () => { throw new Error('public visitor route accessed the account session'); },
      refreshAfterUnauthorized: async () => { throw new Error('public proof attempted to refresh a session'); },
      fetcher: async (input) => {
        const request = new Request(input);
        expect(new URL(request.url).search).toBe('');
        expect(request.credentials).toBe('omit');
        expect(request.headers.get('authorization')).toBeNull();
        expect(request.headers.get('X-HHC-Booking-Proof')).toBe(proof);
        return Response.json({error: 'invalid_proof'}, {status: 401});
      },
    });
    const result = await client.raw.GET('/api/operations/booking/reservations', {
      headers: {'X-HHC-Booking-Proof': proof, Authorization: 'Bearer obsolete'},
    });
    expect(result.response.status).toBe(401);
  });

  it('sends an explicit vehicle booking policy through the authenticated resource settings route', async () => {
    const resource: components['schemas']['ReservableResource'] = {
      photos: [], coverPhotoId: null, id: 'van', key: 'gospel-van', name: 'Gospel van', timezone: 'Asia/Taipei', kind: 'vehicle', approvalMode: 'automatic'
    };
    // Older producers can omit church options and the booking church.
    const settings: components['schemas']['ReservationSettings'] = {
      resourceId: resource.id, enabled: true, version: 2, approvalMode: 'automatic'
    };
    const client = createOperationsClient({
      baseUrl: '', getAccessToken: async () => 'token', refreshAfterUnauthorized: async () => null,
      fetcher: async (input) => {
        const request = new Request(input);
        expect(request.headers.get('If-Match')).toBe('"1"');
        expect(await request.json()).toEqual({enabled: true, approvalMode: 'automatic'});
        return Response.json(settings);
      }
    });
    const result = await client.raw.PUT('/api/admin/operations/resources/{resourceId}/reservation-settings', {
      params: {path: {resourceId: resource.id}, header: {'If-Match': '"1"'}},
      body: {enabled: true, approvalMode: resource.approvalMode}
    });
    expect(result.data?.approvalMode).toBe('automatic');
  });

  it('sends the approval policy shown to the member with the booking request', async () => {
    const client = createOperationsClient({
      baseUrl: '', getAccessToken: async () => 'token', refreshAfterUnauthorized: async () => null,
      fetcher: async (input) => {
        expect(await new Request(input).json()).toMatchObject({expectedApprovalMode: 'manual'});
        return Response.json({error: 'policy_changed'}, {status: 409});
      }
    });
    const result = await client.raw.POST('/api/operations/me/resource-reservations', {
      params: {header: {'Idempotency-Key': 'classroom-request'}},
      body: {resourceId: 'room', purpose: 'Rehearsal', startsAt: '2026-12-12T06:00:00Z', endsAt: '2026-12-12T08:00:00Z', expectedApprovalMode: 'manual'}
    });
    expect(result.response.status).toBe(409);
  });

  it('accepts a privacy-filtered member without email', async () => {
    const member: components['schemas']['ManagedMemberSummary'] = {memberId: 'member', displayName: 'Member'};
    const client = createOperationsClient({baseUrl: '', getAccessToken: async () => 'token', refreshAfterUnauthorized: async () => null,
      fetcher: async () => new Response(JSON.stringify({items: [member], page: 1}), {headers: {'content-type': 'application/json'}})});
    const result = await client.raw.GET('/api/operations/manage/org-units/{unitId}/members', {params: {path: {unitId: 'unit'}}});
    expect(result.data?.items[0]).not.toHaveProperty('email');
  });
  it('exposes admin meeting collection IDs from the new producer and tolerates extra fields', async () => {
    type Meeting = paths['/api/admin/operations/meetings']['get']['responses'][200]['content']['application/json'][number];
    const collections = (meeting: Meeting): string[] => meeting.collectionIds;
    const client = createOperationsClient({baseUrl: '', getAccessToken: async () => 'token', refreshAfterUnauthorized: async () => null,
      fetcher: async () => new Response(JSON.stringify([{id: 'meeting', collectionIds: ['collection'], futureField: true}]), {headers: {'content-type': 'application/json'}})});
    const result = await client.raw.GET('/api/admin/operations/meetings');
    expect(collections(result.data![0])).toEqual(['collection']);
  });
});

it('saves one shared roster for several resources with a version precondition', async () => {
  const resourceIds = ['van-one', 'van-two', 'van-three'];
  const memberIds = ['driver'];
  const body = {name: 'Drivers', memberIds, resourceIds};
  const client = createOperationsClient({
    baseUrl: '', getAccessToken: async () => 'admin-token', refreshAfterUnauthorized: async () => null,
    fetcher: async input => {
      const request = new Request(input);
      expect(request.method).toBe('PUT');
      expect(new URL(request.url).pathname).toBe('/api/admin/operations/booking-rosters/drivers');
      expect(request.headers.get('If-Match')).toBe('"2"');
      expect(request.headers.get('Authorization')).toBe('Bearer admin-token');
      expect(await request.json()).toEqual(body);
      return Response.json({...body, id: 'drivers', version: 3, memberCount: 1, members: [], resources: []});
    },
  });
  const result = await client.raw.PUT('/api/admin/operations/booking-rosters/{id}', {
    params: {path: {id: 'drivers'}, header: {'If-Match': '"2"'}}, body,
  });
  expect(result.data?.resourceIds).toEqual(resourceIds);
  expect(result.data?.memberIds).toEqual(memberIds);
});
