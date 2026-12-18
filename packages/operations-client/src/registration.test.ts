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
const entryId = '5dbb51d5-a126-49ac-be04-e0bbf4c9013f';
const personId = '63e3f41b-3ceb-49ab-bb04-60b43dfd8078';
const expiresAt = '2027-01-01T00:05:00Z';
const receipt = {previewId, count: 1, expiresAt, queued: false};
const review = {previewId, expiresAt, labels: ['合成家庭']};
const roster = {total: 1, asOf: notice.scheduledAt, rows: [{id: personId, label: '合成'}]};
function fixture(replies: (object | number)[] = []) {
  const calls: Request[] = [];
  const refresh = vi.fn(async () => 'renewed');
  const client = createOperationsClient({
    baseUrl: '/gateway',
    getAccessToken: async () => 'initial',
    refreshAfterUnauthorized: refresh,
    fetcher: async (input) => {
      const req = new Request(input);
      calls.push(req);
      const reply = replies.shift();
      if (reply === undefined) throw new Error('Unexpected request');
      if (reply instanceof Response) return reply;
      return typeof reply === 'number'
        ? Response.json({error_code: 'registration_expired'}, {status: reply})
        : Response.json(reply);
    }
  });
  return {calls, refresh, client};
}

describe('native registration', () => {
  it('requires a binary workbook and preserves the reviewed snapshot on authentication refresh', async () => {
    const headers = {'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
    const {client, calls, refresh} = fixture([401, new Response(new Uint8Array([80, 75, 3, 4]), {headers}), {}, new Response('', {headers}), new Response('invalid', {headers})]);
    const download = () => client.registrationReportDownload(eventId, {
      eventVersion, contextVersion: 'active', status: 'all', search: '', page: 1, pageSize: 10, kind: 'roster',
      columns: ['label'], arrivedOnly: false, reportVersion: previewId
    });
    const file = await download();
    expect(file.size).toBe(4);
    expect(refresh).toHaveBeenCalledOnce();
    expect(calls[1]?.headers.get('authorization')).toBe('Bearer renewed');
    expect(calls[1]?.cache).toBe('no-store');
    expect(await calls[0]?.text()).toEqual(await calls[1]?.text());
    for (let i = 0; i < 3; i++) await expect(download()).rejects.toMatchObject({status: 502});
  });

  it('keeps preferences, ticket decisions, settings and reports on separate private routes', async () => {
    const {client, calls} = fixture([{}, {}, {}, {}, {}]);
    await client.myRegistrationPreferences(eventId, {eventVersion, entryId, subjectId: personId, action: 'reminders', allow: false});
    await client.manageRegistrationTravel(eventId, {eventVersion, action: 'approve', revision: entryId, personId});
    await client.manageRegistrationProgram(eventId, {eventVersion, action: 'query'});
    const base = {eventVersion, contextVersion: 'active', status: 'all', search: ''} as const;
    await client.registrationReportSummary(eventId, {...base, includeFinance: false});
    await client.registrationReportPreview(eventId, {...base, page: 1, pageSize: 20, kind: 'roster', columns: ['label'], arrivedOnly: false});
    const staff = '/gateway/api/admin/operations/registrations/events/' + eventId + '/';
    expect(calls.map(req => new URL(req.url).pathname)).toEqual([
      '/gateway/api/operations/me/registrations/events/' + eventId + '/preferences',
      staff + 'travel', staff + 'program', staff + 'reports/summary', staff + 'reports/preview'
    ]);
    expect(calls.every(r => r.cache === 'no-store' && r.method === 'POST')).toBe(true);
  });
  it('keeps group creation, review and sealed changes on the selected event', async () => {
    const {client, calls} = fixture([{}, {}, {}, {}]);
    const base = {eventVersion, scope: 'shuttle_back'};
    await client.listRegistrationGroups(eventId, {eventVersion});
    await client.createRegistrationGroups(eventId, {...base, name: '回程', participants: [personId], groups: [{name: '接駁', capacity: 1, details: ''}]});
    await client.queryRegistrationGroups(eventId, base);
    await client.changeRegistrationGroups(eventId, {...base, operation: notice.operationId, plan: previewId, revision: entryId, action: 'publish', to: personId, seal: 'proof'});
    expect(calls.map(r => new URL(r.url).pathname)).toEqual(['list', 'create', 'query', 'change'].map(action =>
      '/gateway/api/admin/operations/registrations/events/' + eventId + '/groups/' + action));
    expect(await calls[3].json()).toMatchObject({...base, seal: 'proof'});
  });
  it('keeps financial actions separate and binds the member pass to a specific entry', async () => {
    const {client, calls} = fixture([{}, {}, {}, {}, {}]);
    const base = {eventVersion, operationId: notice.operationId};
    const versioned = {...base, ledgerVersion: previewId};
    const line = {personId, itemId: entryId, amount: 150};
    await client.queryRegistrationFees(eventId, {eventVersion, personId});
    await client.assessRegistrationFees(eventId, {...base, charges: [{personId, itemId: entryId}]});
    await client.collectRegistrationFees(eventId, {...versioned, amount: 150, method: 'cash', lines: [line]});
    await client.reverseRegistrationFees(eventId, {...versioned, reverses: entryId, reason: 'duplicate'});
    await client.issueMyRegistrationPass(eventId, {eventVersion, subjectId: personId, entryId});
    for (const [i, action] of ['query', 'assess', 'collect', 'reverse'].entries()) {
      expect(calls[i].method).toBe('POST');
      expect(new URL(calls[i].url).pathname).toBe('/gateway/api/admin/operations/registrations/events/' + eventId + '/fees/' + action);
      expect(calls[i].cache).toBe('no-store');
    }
    expect(await calls[2].json()).toMatchObject({lines: [line], ledgerVersion: previewId});
    expect(await calls[4].json()).toEqual({eventVersion, subjectId: personId, entryId});
  });
  it('reviews a pending cancellation against the whole party revision', async () => {
    const cancellation = {entryId, entryVersion: previewId, people: 2};
    const pending = {...roster, rows: [{...roster.rows[0], cancellation}]};
    const {client, calls} = fixture([pending]);
    const result = await client.queryRegistrationRoster(eventId, {
      contextVersion: 'queue', eventVersion, page: 1, pageSize: 20, search: '', status: 'cancel_pending'
    });
    expect(result.rows[0]?.cancellation).toEqual(cancellation);
    expect(await calls[0]!.json()).toMatchObject({status: 'cancel_pending', search: '', eventVersion});
  });

  it('pins the original selection through preview, recipient lookup and confirmation', async () => {
    const queued = {...receipt, queued: true};
    const {calls, client, refresh} = fixture([401, receipt, review, queued]);
    await expect(client.previewRegistrationNotice(eventId, notice)).resolves.toEqual(receipt);
    await expect(client.reviewRegistrationNoticeRecipients(eventId, previewId, notice)).resolves.toEqual(review);
    await expect(client.confirmRegistrationNotice(eventId, previewId, confirmation)).resolves.toEqual(queued);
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
    const {calls, client} = fixture([roster, {code: previewId}]);
    const query = {eventVersion, contextVersion: 'current', search: '合成', status: 'all', page: 1, pageSize: 10} as const;
    const controller = new AbortController();
    await expect(client.queryRegistrationRoster(eventId, query, controller.signal)).resolves.toEqual(roster);
    expect(new URL(calls[0].url).pathname).toBe('/gateway/api/admin/operations/registrations/events/' + eventId + '/roster');
    controller.abort();
    expect(calls[0].signal.aborted).toBe(true);
    expect(await calls[0].json()).toEqual(query);
    expect(new URL(calls[0].url).search).toBe('');
    const pass = {eventVersion, subjectId: personId};
    await expect(client.issueMyRegistrationPass(eventId, pass)).resolves.toEqual({code: previewId});
    expect(await calls[1].json()).toEqual(pass);
    expect(new URL(calls[1].url).pathname).toBe('/gateway/api/operations/me/registrations/events/' + eventId + '/pass');
    expect(calls[1].headers.get('authorization')).toBe('Bearer initial');
  });
  it('uses exactly one check-in identity for both scan and manual lookup', async () => {
    const first = {checkedAt: notice.scheduledAt, duplicate: false, total: 1};
    const again = {...first, duplicate: true};
    const {client, calls} = fixture([first, again]);
    // @ts-expect-error A check-in needs one identity.
    await expect(client.recordRegistrationCheckIn(eventId, {eventVersion})).rejects.toMatchObject({status: 400});
    // @ts-expect-error A pass and a manual selection are mutually exclusive.
    await expect(client.recordRegistrationCheckIn(eventId, {eventVersion, code: previewId, personId})).rejects.toMatchObject({status: 400});
    expect(calls).toHaveLength(0);
    const scan = {eventVersion, code: previewId};
    const manual = {eventVersion, personId};
    await expect(client.recordRegistrationCheckIn(eventId, scan)).resolves.toEqual(first);
    await expect(client.recordRegistrationCheckIn(eventId, manual)).resolves.toEqual(again);
    for (const req of calls) {
      expect(req.method).toBe('POST');
      expect(req.url).toMatch('/gateway/api/admin/operations/registrations/events/' + eventId + '/check-ins');
      expect(new URL(req.url).search).toBe('');
    }
    expect(await Promise.all(calls.map(req => req.json()))).toEqual([scan, manual]);
  });
  it('separates member and admin writes and preserves all versions and operation IDs', async () => {
    const lifecycle = {action: 'open', eventVersion, operationId: notice.operationId} as const;
    const opened = {eventVersion: notice.contentVersion, published: true, open: true, archived: false};
    const submission = {eventVersion: opened.eventVersion, subjects: [personId], operationId: confirmation.operationId};
    const pending = {entryId, entryVersion: notice.selectionVersion, state: 'pending', late: false, full: false};
    const change = {eventVersion: opened.eventVersion, entryVersion: pending.entryVersion, operationId: previewId};
    const canceled = {...pending, state: 'canceled'};
    const approved = {...pending, state: 'confirmed'};
    const rejected = {...pending, state: 'rejected'};
    const approve = {...change, operationId: '94b3999a-81e6-4250-87c4-6ee07dd08348'};
    const reject = {...change, operationId: '1850c820-22ae-4eeb-94ed-21f6901c69de'};
    const {calls, client} = fixture([opened, pending, canceled, approved, rejected]);
    await expect(client.changeRegistrationEvent(eventId, lifecycle)).resolves.toEqual(opened);
    await expect(client.submitMyRegistration(eventId, submission)).resolves.toEqual(pending);
    await expect(client.requestMyRegistrationCancellation(eventId, entryId, change)).resolves.toEqual(canceled);
    await expect(client.approveRegistration(eventId, entryId, approve)).resolves.toEqual(approved);
    await expect(client.rejectRegistration(eventId, entryId, reject)).resolves.toEqual(rejected);
    const staff = '/gateway/api/admin/operations/registrations/events/' + eventId;
    const self = '/gateway/api/operations/me/registrations/events/' + eventId;
    expect(calls.map(req => new URL(req.url).pathname)).toEqual([
      staff + '/lifecycle', self + '/entries', self + '/entries/' + entryId + '/request-cancel',
      staff + '/entries/' + entryId + '/approve', staff + '/entries/' + entryId + '/reject'
    ]);
    expect(calls.every(req => req.method === 'POST' && !new URL(req.url).search)).toBe(true);
    expect(await Promise.all(calls.map(req => req.json()))).toEqual([lifecycle, submission, change, approve, reject]);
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

it('loads only the authorized registration event page, never following a redirect or caching', async () => {
  const result = {rows: [], total: 0, maxRetentionDays: 0, intakeEnabled: false};
  const {client, calls} = fixture([result]);
  const query = {page: 1, pageSize: 20};
  await expect(client.queryRegistrationEvents(query)).resolves.toEqual(result);
  expect(calls[0].method).toBe('POST');
  expect(calls[0].cache).toBe('no-store');
  expect(calls[0].redirect).toBe('error');
  expect(new URL(calls[0].url).pathname).toBe('/gateway/api/admin/operations/registrations/events/query');
  expect(await calls[0].json()).toEqual(query);
});

it('queries my own registrations without accepting a caller identity', async () => {
  const page = {rows: [], total: 0, intakeEnabled: false};
  const {client, calls} = fixture([page]);
  const query = {page: 1, pageSize: 20};
  await expect(client.queryMyRegistrations(query)).resolves.toEqual(page);
  expect(new URL(calls[0].url).pathname).toBe('/gateway/api/operations/me/registrations/query');
  expect(calls[0].method).toBe('POST');
  expect(calls[0].cache).toBe('no-store');
  expect(calls[0].redirect).toBe('error');
  expect(await calls[0].json()).toEqual(query);
});

it('uses authenticated no-store review and exposes only the validated answer location on 422', async () => {
  const {client, calls} = fixture([{rows:[]}]);
  await client.listRegistrationForms({subjects:[personId]});
  expect(new URL(calls[0]!.url).pathname).toBe('/gateway/api/operations/me/registrations/forms/query');
  expect(calls[0]?.cache).toBe('no-store');
  const test = createOperationsClient({
    baseUrl: '/gateway', getAccessToken: async () => 'test', refreshAfterUnauthorized: async () => null,
    fetcher: async (input) => {
      const request = new Request(input);
      expect(request.url.endsWith('/' + eventId + '/forms/review')).toBe(true);
      expect(request.cache).toBe('no-store');
      return Response.json({error:'required_answer',question:entryId,person:-1,message:'private answer'}, {status:422});
    }
  });
  const review = test.reviewRegistrationForm(eventId, {eventVersion, programRevision:previewId, surfaceRevision:entryId,
    subjects:[personId], common:[], people:[[]]});
  await expect(review).rejects.toMatchObject({status:422,code:'required_answer',question:entryId,person:-1});
  await expect(review).rejects.not.toThrow('private answer');
});

it('binds a whole exception to the observed extra seats and the decision reason', async () => {
  const admission = {entryId, entryVersion: previewId, people: 3, late: true, full: true, extra: 1, canApprove: true};
  const {client, calls} = fixture([{...roster, rows: [{id: entryId, label: '申請 5DBB51D5', admission}]}, {}]);
  const result = await client.queryRegistrationRoster(eventId, {
    contextVersion: 'review', eventVersion, status: 'pending', search: '', page: 1, pageSize: 10
  });
  expect(result.rows[0]?.admission).toEqual(admission);
  const command = {entryVersion: previewId, eventVersion, operationId: personId,
    expectedExtra: admission.extra, reason: 'verified_exception'} as const;
  await client.approveRegistration(eventId, entryId, command);
  expect(await calls[1]!.json()).toEqual(command);
  expect(new URL(calls[1]!.url).pathname).toMatch(/\/approve$/);
});

it('keeps companion secrets in the authenticated member body and staff matching on the staff host path', async () => {
  const command = {action: 'join', eventVersion, entryId, subjectId: personId, code: 'ABCDEFGHIJKLMNOP'} as const;
  const {client, calls} = fixture([{enabled: true, joined: true, rows: []}, {enabled: true, rows: []}]);
  await client.myRegistrationCompanions(eventId, command);
  await client.manageRegistrationCompanions(eventId, {action: 'list', eventVersion});
  expect(await calls[0]!.json()).toEqual(command);
  expect(calls.map(c => new URL(c.url).pathname)).toEqual([
    '/gateway/api/operations/me/registrations/events/' + eventId + '/companions',
    '/gateway/api/admin/operations/registrations/events/' + eventId + '/companions'
  ]);
  for (const call of calls) {
    expect(call.cache).toBe('no-store');
    expect(new URL(call.url).search).toBe('');
  }
});

it('keeps rehearsal-only reports and guest verification outside the published SDK', () => {
  const {client} = fixture();
  type Preview = Parameters<typeof client.registrationReportPreview>[1];
  type Download = Parameters<typeof client.registrationReportDownload>[1];
  type Forbidden = Extract<Preview['kind'] | Download['kind'], 'needs' | 'emergency' | 'ticket'>;
  const excludesSensitive: [Forbidden] extends [never] ? true : false = true;
  expect(excludesSensitive).toBe(true);
  const forbiddenGuest = () => {
    // @ts-expect-error the isolated inbox has no public gateway route
    void client.raw.POST('/api/operations/registrations/guest', {body: {action: 'form', link: eventId}});
  };
  expect(forbiddenGuest).toBeTypeOf('function');
});
