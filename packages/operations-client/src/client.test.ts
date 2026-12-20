import {describe, expect, it, vi} from 'vitest';
import {createOperationsClient} from './client';
import type {BookingQueue, ResourceSearchQuery} from './index.js';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});
}

describe('Operations client authentication', () => {
  it('refreshes once after 401 and retries the original request once', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({}, 401))
      .mockResolvedValueOnce(json({memberships: [], orgRoles: [], responsibilities: [], entitlements: [], version: 'a'.repeat(64)}));
    const refresh = vi.fn(async () => 'new-token');
    const client = createOperationsClient({
      baseUrl: '/api/operations',
      getAccessToken: async () => 'old-token',
      refreshAfterUnauthorized: refresh,
      fetcher
    });

    await expect(client.getMyAccess()).resolves.toMatchObject({version: 'a'.repeat(64)});
    expect(refresh).toHaveBeenCalledOnce();
    expect(fetcher).toHaveBeenCalledTimes(2);
    const retriedRequest = fetcher.mock.calls[1]?.[0];
    expect(retriedRequest).toBeInstanceOf(Request);
    expect((retriedRequest as Request).headers.get('authorization')).toBe('Bearer new-token');
  });

  it.each(['approve', 'reject', 'cancel'] as const)('does not replay membership %s after a 401', async action => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({}, 401));
    const refresh = vi.fn(async () => 'renewed');
    const client = createOperationsClient({
      baseUrl: '/prefix', getAccessToken: async () => 'original', refreshAfterUnauthorized: refresh, fetcher
    });
    const result = await client.raw.POST('/api/admin/operations/church-memberships/{id}/{action}', {
      params: {path: {id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', action}, header: {'If-Match': '1'}}
    });
    expect(result.response.status).toBe(401);
    expect(refresh).toHaveBeenCalledOnce();
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('keeps directory and queue queries separate from legacy member arrays', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({items: [], page: 2}))
      .mockResolvedValueOnce(json({items: [], page: 1})).mockResolvedValueOnce(json([]));
    const client = createOperationsClient({
      baseUrl: '', getAccessToken: async () => 'current', refreshAfterUnauthorized: async () => null, fetcher
    });
    const directory = await client.raw.GET('/api/admin/operations/member-directory', {params:{query:{q:'Lin',page:2}}});
    const queue = await client.raw.GET('/api/admin/operations/membership-request-queue', {params:{query:{memberId:'member'}}});
    const legacy = await client.raw.GET('/api/admin/operations/members');
    expect(directory.data?.page).toBe(2);
    expect(queue.data?.items).toEqual([]);
    expect(legacy.data).toEqual([]);
    expect(fetcher.mock.calls.map(([req]) => new URL((req as Request).url).search)).toEqual(['?q=Lin&page=2','?memberId=member','']);
  });

  it('does not refresh or retry 403', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({}, 403));
    const refresh = vi.fn(async () => 'new-token');
    const client = createOperationsClient({
      baseUrl: '/api/operations',
      getAccessToken: async () => 'old-token',
      refreshAfterUnauthorized: refresh,
      fetcher
    });

    await expect(client.getMyAccess()).rejects.toMatchObject({status: 403});
    expect(refresh).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('preserves the final-binding conflict code without refreshing', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({error: 'conflict', error_code: 'last_binding_requires_membership_end', message: 'Removing the final binding ends church membership'}, 409));
    const refresh = vi.fn(async () => 'new-token');
    const client = createOperationsClient({baseUrl: '/api/operations', getAccessToken: async () => 'old-token', refreshAfterUnauthorized: refresh, fetcher});

    await expect(client.getMyAccess()).rejects.toMatchObject({status: 409, code: 'last_binding_requires_membership_end'});
    expect(refresh).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('sends final-binding intent in the DELETE query string', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({id: 'binding-1', version: 2}));
    const client = createOperationsClient({baseUrl: '', getAccessToken: async () => 'token', refreshAfterUnauthorized: async () => null, fetcher});

    await client.raw.DELETE('/api/admin/operations/org-memberships/{id}', {
      params: {path: {id: 'binding-1'}, header: {'If-Match': '"1"'}, query: {endChurchMembership: true}}
    });

    const request = fetcher.mock.calls[0]?.[0] as Request;
    expect(request.url).toBe('http://localhost/api/admin/operations/org-memberships/binding-1?endChurchMembership=true');
    expect(await request.clone().text()).toBe('');
  });

  it('uses the contract path without sending trusted Gateway headers', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({memberships: [], orgRoles: [], responsibilities: [], entitlements: [], version: 'a'.repeat(64)}));
    const client = createOperationsClient({
      baseUrl: '',
      getAccessToken: async () => 'token',
      refreshAfterUnauthorized: async () => null,
      fetcher
    });

    await client.getMyAccess();

    const request = fetcher.mock.calls[0]?.[0] as Request;
    expect(request.url).toBe('http://localhost/api/operations/me/access');
    expect(request.headers.has('x-hhc-scopes')).toBe(false);
  });

  it('keeps member list sorting and church projection fields in the generated contract', async () => {
    const member = {
      id: 'member-1', accountUserId: 'account-1', churchOrgUnitId: 'church-1',
      churchStatus: 'active' as const, churchName: 'HHC', version: 1,
      createdAt: '2026-09-23T00:00:00Z', updatedAt: '2026-09-23T00:00:00Z'
    };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json([member]));
    const client = createOperationsClient({baseUrl: '', getAccessToken: async () => 'token', refreshAfterUnauthorized: async () => null, fetcher});

    const result = await client.raw.GET('/api/admin/operations/members', {
      params: {query: {sort: 'church', direction: 'desc', page: 2, limit: 50}}
    });

    expect(result.data?.[0]).toMatchObject({churchOrgUnitId: 'church-1', churchStatus: 'active', churchName: 'HHC'});
    const request = fetcher.mock.calls[0]?.[0] as Request;
    expect(request.url).toBe('http://localhost/api/admin/operations/members?sort=church&direction=desc&page=2&limit=50');
  });

  it('keeps the bounded effective-member verification endpoint in the generated contract', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({accountUserIds: ['account-1']}));
    const client = createOperationsClient({baseUrl: '', getAccessToken: async () => 'token', refreshAfterUnauthorized: async () => null, fetcher});

    const result = await client.raw.POST('/api/admin/operations/members/effective-verification', {
      body: {accountUserIds: ['account-1', 'account-2']}
    });

    expect(result.data).toEqual({accountUserIds: ['account-1']});
    const request = fetcher.mock.calls[0]?.[0] as Request;
    expect(request.url).toBe('http://localhost/api/admin/operations/members/effective-verification');
    expect(await request.clone().json()).toEqual({accountUserIds: ['account-1', 'account-2']});
  });

  it('keeps the Account unit-management routes in the generated client', async () => {
	const fetcher = vi.fn<typeof fetch>()
	  .mockResolvedValueOnce(json({items: []}))
	  .mockResolvedValueOnce(json({unit: {id: 'unit-1'}, children: [], actions: {}}))
	  .mockResolvedValueOnce(json({items: []}))
	  .mockResolvedValueOnce(json({memberId: 'member-1', displayName: 'Member', email: 'member@example.test', affiliations: [], entitlementCodes: [], actions: {}}, 201))
	  .mockResolvedValueOnce(json({matched: 1, changed: 1}));
	const client = createOperationsClient({baseUrl: '', getAccessToken: async () => 'token', refreshAfterUnauthorized: async () => null, fetcher});

	await client.raw.GET('/api/operations/manage/roots');
	await client.raw.GET('/api/operations/manage/org-units/{unitId}', {params: {path: {unitId: 'unit-1'}, query: {includeArchived: true}}});
	await client.raw.GET('/api/operations/manage/org-units/{unitId}/account-candidates', {params: {path: {unitId: 'unit-1'}, query: {q: '王小', limit: 20}}});
	await client.raw.POST('/api/operations/manage/org-units/{unitId}/members', {params: {path: {unitId: 'unit-1'}, header: {'Idempotency-Key': 'admit'}}, body: {accountUserId: 'account-1'}});
	await client.raw.POST('/api/operations/manage/org-units/{unitId}/entitlements/batch', {params: {path: {unitId: 'unit-1'}, header: {'Idempotency-Key': 'grant'}}, body: {memberIds: ['member-1'], entitlementCode: 'bulletin.general.zh-Hant.access', operation: 'grant'}});

	const [, folder, candidates, admission, entitlement] = fetcher.mock.calls.map(([input]) => input as Request);
	expect(folder.url).toContain('/api/operations/manage/org-units/unit-1?includeArchived=true');
	expect(candidates.url).toContain('q=%E7%8E%8B%E5%B0%8F');
	expect(admission.headers.get('idempotency-key')).toBe('admit');
	expect(entitlement.headers.get('idempotency-key')).toBe('grant');
  });
});

it('preserves an explicit empty unit policy and sends a typed video grant', async () => {
 const bodies: unknown[] = [];
 const fetcher: typeof fetch = async input => { bodies.push(await (input as Request).json()); return json({}); };
 const client = createOperationsClient({baseUrl: '', getAccessToken: async () => 'token', refreshAfterUnauthorized: async () => null, fetcher});
 await client.raw.PUT('/api/operations/manage/org-units/{unitId}', {
  params: {path: {unitId: 'unit'}, header: {'If-Match':'"1"','Idempotency-Key':'policy'}},
  body: {name:'Group',grantableEntitlementCodes:[]}
 });
 await client.raw.POST('/api/operations/manage/org-units/{unitId}/entitlements/batch', {
  params: {path:{unitId:'unit'},header:{'Idempotency-Key':'grant'}},
  body:{memberIds:['member'],entitlementCode:'video.meeting-recordings.access',operation:'grant'}
 });
 await client.raw.PUT('/api/operations/manage/org-units/{unitId}', {params:{path:{unitId:'unit'},header:{'If-Match':'"1"','Idempotency-Key':'inherit'}},body:{name:'Group',inheritsGrantableEntitlements:true}});
 expect(bodies).toEqual([{name:'Group',grantableEntitlementCodes:[]},{memberIds:['member'],entitlementCode:'video.meeting-recordings.access',operation:'grant'},{name:'Group',inheritsGrantableEntitlements:true}]);
});

it('carries admission entitlements through both existing routes with stable keys', async () => {
 const bodies: unknown[]=[];
 const keys: (string|null)[]=[];
 const client=createOperationsClient({baseUrl:'',getAccessToken:async()=>'token',refreshAfterUnauthorized:async()=>null,fetcher:async input=>{
  const request=input as Request; bodies.push(await request.json()); keys.push(request.headers.get('Idempotency-Key')); return json({});
 }});
 await client.raw.POST('/api/operations/manage/org-units/{unitId}/members',{
  params:{path:{unitId:'unit'},header:{'Idempotency-Key':'account-admit'}},body:{accountUserId:'account',entitlementCodes:['bulletin.general.zh-Hant.access']}
 });
 await client.raw.POST('/api/admin/operations/org-units/{id}/members/batch',{
  params:{path:{id:'unit'},header:{'Idempotency-Key':'admin-admit'}},body:{accountUserIds:['account'],entitlementCodes:['video.meeting-recordings.access']}
 });
 expect(bodies).toEqual([{accountUserId:'account',entitlementCodes:['bulletin.general.zh-Hant.access']},{accountUserIds:['account'],entitlementCodes:['video.meeting-recordings.access']}]);
 expect(keys).toEqual(['account-admit','admin-admit']);
});

describe('booking operations', () => {
  function setup() {
    const fetcher = vi.fn<typeof fetch>();
    const getAccessToken = vi.fn(async () => 'member');
    const refreshAfterUnauthorized = vi.fn(async () => 'refreshed');
    const client = createOperationsClient({baseUrl: '/gateway', getAccessToken, refreshAfterUnauthorized, fetcher});
    const request = (index: number) => fetcher.mock.calls[index][0] as Request;
    return {client, fetcher, request, getAccessToken, refreshAfterUnauthorized};
  }

  const from = '2026-12-24T10:00:00+08:00';
  const to = '2026-12-24T11:00:00+08:00';
  const move = {startsAt: from, endsAt: to, expectedApprovalMode: 'manual' as const};
  const source = {reservationId: 'source', version: 3, idempotencyKey: 'original-key'};

  it('uses one comma-separated equipment filter and keeps visitor search anonymous', async () => {
    const {client, fetcher, request, getAccessToken} = setup();
    const page = {items: [], asOf: from, nextCursor: 'page-2'};
    fetcher.mockResolvedValueOnce(json(page)).mockResolvedValueOnce(json(page));
    const query: ResourceSearchQuery = {
      kind: 'venue', from, to, minCapacity: 12, equipment: ['projector', 'audio'], cursor: 'page-1'
    };
    await expect(client.searchPublicBookingResources(query)).resolves.toEqual(page);
    expect(getAccessToken).not.toHaveBeenCalled();
    expect(request(0).credentials).toBe('omit');
    expect(request(0).headers.has('authorization')).toBe(false);
    await expect(client.searchMyReservableResources(query)).resolves.toEqual(page);
    expect(request(1).headers.get('authorization')).toBe('Bearer member');
    for (const [index, prefix] of ['booking', 'me'].entries()) {
      const url = new URL(request(index).url);
      expect(url.pathname).toBe('/gateway/api/operations/' + prefix + '/resource-search');
      expect(url.searchParams.getAll('equipment')).toEqual(['projector,audio']);
      expect(url.searchParams.toString()).toBe(new URLSearchParams({...query, equipment: 'projector,audio', minCapacity: '12'}).toString());
      expect(request(index).cache).toBe('no-store');
    }
  });

  it('preserves queue filters, redacted rows, affectedBy and cancellation without fetching details', async () => {
    const {client, fetcher, request} = setup();
    const page: BookingQueue = {
      items: [{reservationId: 'source', resourceId: 'van', resourceName: 'Van', kind: 'vehicle', status: 'approved',
        startsAt: from, endsAt: to, version: 3, reasons: [], availableActions: []}],
      counts: {today: 1, urgent: 0, changes: 0, notificationFailures: 0, attention: 0, all: 2},
      asOf: from, nextCursor: 'next'
    };
    const query = {view: 'all', kind: 'vehicle', from, to, resourceId: 'van', cursor: 'last', limit: 1} as const;
    fetcher.mockResolvedValueOnce(json(page)).mockResolvedValueOnce(json([]));
    const controller = new AbortController();
    await expect(client.listBookingQueue(query, controller.signal)).resolves.toEqual(page);
    expect(fetcher).toHaveBeenCalledOnce();
    const url = new URL(request(0).url);
    expect(url.pathname).toBe('/gateway/api/admin/operations/booking-queue');
    expect(url.searchParams.toString()).toBe(new URLSearchParams({...query, limit: '1'}).toString());
    expect(request(0).cache).toBe('no-store');
    controller.abort();
    expect(request(0).signal.aborted).toBe(true);
    await expect(client.listResourceReservations({affectedBy: 'source'})).resolves.toEqual([]);
    expect(request(1).url).toMatch(/\/resource-reservations\?affectedBy=source$/);
  });

  it('sends the original source version, key and the selected target through one auth retry', async () => {
    const {client, fetcher, request} = setup();
    const target = {affectedReservationId: 'chosen', affectedVersion: 9};
    fetcher.mockResolvedValueOnce(json({}, 401)).mockResolvedValueOnce(json({queued: true}));
    await expect(client.notifyAffectedReservation(source, target)).resolves.toEqual({queued: true});
    expect(fetcher).toHaveBeenCalledTimes(2);
    for (const [index, token] of ['member', 'refreshed'].entries()) {
      const sent = request(index);
      expect(sent.method).toBe('POST');
      expect(sent.url).toMatch(/\/admin\/operations\/resource-reservations\/source\/notify-affected$/);
      expect(sent.headers.get('authorization')).toBe('Bearer ' + token);
      expect(sent.headers.get('If-Match')).toBe('"3"');
      expect(sent.headers.get('Idempotency-Key')).toBe('original-key');
      expect(await sent.json()).toEqual(target);
    }
  });

  it('confirms a missing handoff without converting it to a condition report or retrying a stale write', async () => {
    const {client, fetcher, request} = setup();
    fetcher.mockResolvedValueOnce(json({error: 'version_mismatch'}, 412));
    await expect(client.confirmAdminVehicleHandoff(source, {reason: 'unused_verified'}))
      .rejects.toMatchObject({status: 412, code: 'version_mismatch'});
    expect(fetcher).toHaveBeenCalledOnce();
    expect(request(0).url).toMatch(/\/source\/confirm-handoff$/);
    expect(request(0).headers.get('If-Match')).toBe('"3"');
    expect(request(0).headers.get('Idempotency-Key')).toBe('original-key');
    expect(await request(0).json()).toEqual({reason: 'unused_verified'});
  });

  it('keeps visitor proof in the header and member rescheduling on the authenticated route', async () => {
    const {client, fetcher, request, getAccessToken, refreshAfterUnauthorized} = setup();
    const proof = 'x'.repeat(43);
    fetcher.mockResolvedValueOnce(json({error: 'invalid_proof'}, 401))
      .mockResolvedValueOnce(json({error: 'vehicle_unavailable'}, 409));
    await expect(client.rescheduleVisitorBooking(source, move, proof)).rejects.toMatchObject({status: 401});
    expect(getAccessToken).not.toHaveBeenCalled();
    expect(request(0).credentials).toBe('omit');
    expect(request(0).url).toMatch(/\/booking\/reservations\/source\/reschedule$/);
    expect(request(0).headers.get('X-HHC-Booking-Proof')).toBe(proof);
    await expect(client.rescheduleMyResourceReservation(source, move))
      .rejects.toMatchObject({status: 409, code: 'vehicle_unavailable'});
    expect(request(1).url).toMatch(/\/me\/resource-reservations\/source\/reschedule$/);
    expect(request(1).headers.has('X-HHC-Booking-Proof')).toBe(false);
    expect(request(1).headers.get('authorization')).toBe('Bearer member');
    expect(refreshAfterUnauthorized).not.toHaveBeenCalled();
    for (const sent of [request(0), request(1)]) {
      expect(sent.headers.get('If-Match')).toBe('"3"');
      expect(sent.headers.get('Idempotency-Key')).toBe('original-key');
      expect(await sent.json()).toEqual(move);
    }
  });
});
