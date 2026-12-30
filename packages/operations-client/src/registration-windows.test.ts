import {describe, expect, it, vi} from 'vitest';
import {createRegistrationWindowsClient, type AnnualDeadlineReview, type AnnualDeadlineCommand, type RegistrationWindow, type RegistrationWindowSubmission} from './index.js';

const eventId = '10000000-0000-4000-8000-000000000001';
const eventVersion = '20000000-0000-4000-8000-000000000001';
const schedule: RegistrationWindow = {
  eventId, title: 'Event', opensAt: '2027-01-01T00:00:00Z', closesAt: '2027-01-02T00:00:00Z',
  endsAt: '2027-01-03T00:00:00Z', paused: false, testerIds: [eventId], managerIds: [],
  draft: {annual: false, modules: [], settings: {}}
};
const submission: RegistrationWindowSubmission = {
  eventId, eventVersion, mode: 'trial', operationId: eventId, subjects: [eventId],
  application: {programRevision: eventId, surfaceRevision: eventVersion, common: [], people: [[]]}
};
const options = {
  baseUrl: '/gateway',
  getAccessToken: async () => 'initial',
  refreshAfterUnauthorized: async () => { throw new Error('unexpected refresh'); }
};

it('keeps annual housing commands on the staff-only route with independent revisions', async () => {
  const sent: unknown[] = [];
  const {admin} = createRegistrationWindowsClient({...options, fetcher: async input => {
    const request = input as Request;
    expect(new URL(request.url).pathname).toBe('/gateway/api/admin/operations/registrations/windows/agent');
    expect(request.cache).toBe('no-store');
    sent.push(await request.json());
    return Response.json({});
  }});
  const scope = {eventId, eventVersion, authorityId:eventId};
  const deadline = {...scope, action:'stayDeadline' as const, controlVersion:eventVersion, stayChangeUntil:schedule.endsAt};
  const query = {...scope, action:'rooms' as const, night:'2027-01-02'};
  await admin.stayDeadline(deadline);
  await admin.rooms(query);
  const tracking = {eventId, eventVersion, action: 'track', bookingId: eventId, revision: eventId,
    trackingVersion: '30000000-0000-8000-8000-000000000001', outcome: 'resolved'} as const;
  await admin.track(tracking);
  expect(sent).toEqual([deadline,query,tracking]);
});

describe('registration windows', () => {
  it('posts each private command only to its own audience with all identifiers in JSON', async () => {
    const sent: [string, unknown][] = [];
    const {admin, me} = createRegistrationWindowsClient({...options, fetcher: async input => {
      const request = input instanceof Request ? input : new Request(input);
      expect(request.method).toBe('POST');
      expect(request.cache).toBe('no-store');
      expect(request.redirect).toBe('error');
      expect(request.referrerPolicy).toBe('no-referrer');
      expect(request.headers.get('authorization')).toBe('Bearer initial');
      expect(request.headers.get('content-type')).toBe('application/json');
      const url = new URL(request.url);
      sent.push([url.pathname + url.search, await request.json()]);
      return Response.json({rows: [], managed: []});
    }});
    const staff = '/gateway/api/admin/operations/registrations/windows/';
    const member = '/gateway/api/operations/me/registrations/windows/';
    const desk = {eventId, mode: 'live', page: 1, size: 100} as const;
    const decision = {eventId, mode: 'trial', entryId: eventId, entryVersion: eventVersion, decision: 'reject'} as const;
    const reset = {eventId, eventVersion};
    const edit = {...schedule, eventVersion};
    await admin.query({eventId});
    const policy = {eventId,eventVersion,authorityId:eventId,action:'query'} as const;
    expect(me).not.toHaveProperty('guestPolicy');
    await admin.guestPolicy(policy);
    await admin.preview(schedule);
    await admin.save(edit);
    await admin.desk(desk);
    await admin.decide(decision);
    await admin.reset(reset);
    const pause = {eventId, controlVersion: eventVersion, paused: true};
    await admin.pause(pause);
    expect(me).not.toHaveProperty('pause');
    expect(await me.query({})).toEqual({rows: [], managed: []});
    await me.review(submission);
    await me.submit(submission);
    await me.desk(desk);
    await me.decide(decision);
    await me.reset(reset);
    expect(sent).toEqual([
      [staff + 'query', {eventId}], [staff + 'guest-policy', policy], [staff + 'preview', schedule], [staff + 'save', edit],
      [staff + 'desk', desk], [staff + 'decide', decision], [staff + 'reset', reset], [staff + 'pause', pause],
      [member + 'query', {}], [member + 'review', submission], [member + 'submit', submission],
      [member + 'desk', desk], [member + 'decide', decision], [member + 'reset', reset]
    ]);
  });

  it('refreshes a 401 once and preserves mode, operation ID and body, then stops on conflict', async () => {
    const refreshAfterUnauthorized = vi.fn(async () => 'renewed');
    const tokens: (string | null)[] = [];
    const live = {...submission, mode: 'live'} as const;
    const {me} = createRegistrationWindowsClient({...options, refreshAfterUnauthorized, fetcher: async input => {
      const request = input instanceof Request ? input : new Request(input);
      expect(await request.json()).toEqual(live);
      tokens.push(request.headers.get('authorization'));
      return Response.json({error: 'stale_version'}, {status: tokens.length === 1 ? 401 : 409});
    }});
    await expect(me.submit(live)).rejects.toMatchObject({status: 409, code: 'stale_version'});
    expect(tokens).toEqual(['Bearer initial', 'Bearer renewed']);
    expect(refreshAfterUnauthorized).toHaveBeenCalledExactlyOnceWith('initial');
  });

  it('propagates cancellation and denies unexpected base URLs before dispatch', async () => {
    const controller = new AbortController();
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      new Request(input).signal.throwIfAborted();
      return Response.json({});
    });
    expect(() => createRegistrationWindowsClient({...options, fetcher, baseUrl: '/gateway?override'})).toThrow();
    controller.abort();
    const {admin} = createRegistrationWindowsClient({...options, fetcher});
    await expect(admin.query({}, controller.signal)).rejects.toMatchObject({name: 'AbortError'});
    expect(fetcher).toHaveBeenCalledOnce();
  });
});

it('keeps office proofs admin-only, no-store and single use even on a 401', async () => {
  const body = {eventId, eventVersion, proofId: eventId};
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const r = input as Request;
    expect(r.cache).toBe('no-store');
    expect(r.redirect).toBe('error');
    expect(r.referrerPolicy).toBe('no-referrer');
    expect(r.method).toBe('POST');
    expect(new URL(r.url).pathname).toMatch(/^\/gateway\/api\/admin\/operations\/registrations\/windows\/office-(download|view)$/);
    expect(await r.json()).toMatchObject(body);
    return Response.json({}, {status: 401});
  });
  const {admin, me} = createRegistrationWindowsClient({...options, fetcher});
  expect(me).not.toHaveProperty('officeView');
  expect(me).not.toHaveProperty('officeDownload');
  await expect(admin.officeView({...body, view: 'missing'})).rejects.toMatchObject({status: 401});
  await expect(admin.officeDownload(body)).rejects.toMatchObject({status: 401});
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('opts in to the working roster without legacy passport export settings', async () => {
  const body = {eventId,eventVersion,proofId:eventId,workingRoster:true as const};
  const {admin}=createRegistrationWindowsClient({...options,fetcher:async input=>{
    const request=input as Request;
    expect(await request.json()).toEqual(body);
    return Response.json({}, {status: 403});
  }});
  await expect(admin.officeDownload(body)).rejects.toMatchObject({status:403});
});

it('rejects a disguised error page in place of the office workbook', async () => {
  const {admin} = createRegistrationWindowsClient({...options, fetcher: async () => new Response('unauthorized', {
    headers: {'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}
  })});
  await expect(admin.officeDownload({eventId, eventVersion, proofId: eventId})).rejects.toMatchObject({status: 502});
});

it('preserves optional viewer terms alongside older name-only family room peers', async () => {
  const familyRoomPeers = [{name:'A',relationship:'spouse'}, {name:'B'}];
  const {me} = createRegistrationWindowsClient({...options, fetcher: async () =>
    Response.json({revision:eventVersion,choice:'family',locked:false,people:3,familyRoomPeers})});
  const status = await me.stay({eventId,entryId:eventVersion,stay:{action:'status'}});
  expect(status.familyRoomPeers?.map(peer=>peer.relationship)).toEqual(['spouse',undefined]);
});

it('sends room invitations only to the member query in a protected POST body', async () => {
  const {me} = createRegistrationWindowsClient({...options, fetcher: async input => {
    const request=input as Request;
    expect(request.url).toMatch(/windows\/query$/);
    expect(request.method).toBe('POST');
    expect(await request.json()).toEqual({eventId,stay:{action:'preview',code:'TESTABCDTESTABCD'}});
    return Response.json({groupId:eventId,people:3});
  }});
  expect((await me.stay({eventId,stay:{action:'preview',code:'TESTABCDTESTABCD'}})).people).toBe(3);
});

it('keeps staff changes and booking batches on the authenticated admin route and never replays a write', async () => {
  const paths: string[]=[];
  const fetcher:typeof fetch=async input=>{
    const req=input as Request;
    paths.push(new URL(req.url).pathname);
    expect(req.cache).toBe('no-store');
    expect((await req.json()).authorityId).toBe(eventId);
    return new Response('{}',{status:401,headers:{'content-type':'application/json'}});
  };
  const {admin,me}=createRegistrationWindowsClient({...options,fetcher});
  const scope={eventId,eventVersion,authorityId:eventId};
  await expect(admin.managers({...scope,action:'add',revision:eventId,accountId:eventId})).rejects.toMatchObject({status:401});
  await expect(admin.agent({...scope,action:'revoke',subjectId:eventId,entryId:eventId,revision:eventVersion})).rejects.toMatchObject({status:401});
  await expect(admin.officeView({...scope,proofId:eventId,view:'tickets',booking:{code:'AABBCCDD-01',action:'assign',batchId:eventId,recipient:'Synthetic'}})).rejects.toMatchObject({status:401});
  expect(paths).toEqual(['managers','agent','office-view'].map(name=>'/gateway/api/admin/operations/registrations/windows/'+name));
  expect(me).not.toHaveProperty('managers');
  expect(me).not.toHaveProperty('agent');
});

it('keeps family suggestions and individual room requests on the signed-in member route', async () => {
  const person = {action:'stay' as const, choice:'friends' as const, subjectId:eventId,
    revision:eventVersion, agentVersion:eventId, code:'TESTABCDTESTABCD'};
  const calls:unknown[]=[];
  const {me} = createRegistrationWindowsClient({...options, fetcher: async input => {
    const req=input as Request;
    expect(req.url).toMatch(/windows\/query$/);
    expect(req.method).toBe('POST');
    expect(req.cache).toBe('no-store');
    calls.push(await req.json());
    return Response.json(calls.length===1?{suggestFamily:true,familyLocked:true,familyHostName:'測試甲',members:[]}:{entryId:eventVersion,mode:'live',state:'confirmed'});
  }});
  const suggestion=await me.stay({eventId,stay:{action:'family'}});
  expect(suggestion.suggestFamily).toBe(true);
  expect(suggestion.familyHostName).toBe('測試甲');
  await me.person({eventId,entryId:eventVersion,person});
  expect(calls).toEqual([{eventId,stay:{action:'family'}},{eventId,entryId:eventVersion,person}]);
});

it('distinguishes legacy intake from all types disabled and never retries a stale policy', async () => {
  const rows = [{eventId}, {eventId, guestPolicy: {revision:eventVersion, types:[]}}];
  const fetcher = vi.fn(async (input: RequestInfo | URL) =>
    new URL((input as Request).url).pathname.endsWith('/guest-policy')
      ? Response.json({code:'conflict'}, {status:409})
      : Response.json({rows}));
  const {me, admin} = createRegistrationWindowsClient({...options, fetcher});
  const result = await me.query({});
  expect(result.rows[0]?.guestPolicy).toBeUndefined();
  expect(result.rows[1]?.guestPolicy?.types).toEqual([]);
  await expect(admin.guestPolicy({eventId, eventVersion, authorityId:eventId, action:'apply',
    expectedPolicyRevision:eventId, previewId:eventVersion, types:[]})).rejects.toMatchObject({status:409});
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('separates admin form versions from member answers without caching or redirects', async () => {
  const sent: string[] = [];
  const {admin, me} = createRegistrationWindowsClient({...options, fetcher: async input => {
    const request = input as Request;
    expect(request.method).toBe('POST');
    expect(request.cache).toBe('no-store');
    expect(request.redirect).toBe('error');
    expect(request.referrerPolicy).toBe('no-referrer');
    sent.push(new URL(request.url).pathname);
    expect(await request.json()).toMatchObject({eventId, action:'query'});
    return Response.json({eventId});
  }});
  const controller = new AbortController();
  await admin.manageRegistrationWindowFormStudio({eventId, eventVersion, authorityId:eventId, action:'query'}, controller.signal);
  await me.submitRegistrationWindowFormStudio({eventId, entryId:eventVersion, action:'query'}, controller.signal);
  expect(sent).toEqual(['/gateway/api/admin/operations/registrations/windows/form-studio',
    '/gateway/api/operations/me/registrations/windows/form-studio']);
});

it('keeps three exclusive deadlines intact through preview and apply on the staff route', async () => {
  const sent: unknown[] = [];
  const {admin, me} = createRegistrationWindowsClient({...options, fetcher: async input => {
    const request = input as Request;
    expect(new URL(request.url).pathname).toBe('/gateway/api/admin/operations/registrations/windows/agent');
    expect(request.cache).toBe('no-store');
    const body = await request.json();
    sent.push(body);
    const {closesAt, supplementUntil, stayChangeUntil, controlVersion, action} = body as AnnualDeadlineCommand;
    const review: AnnualDeadlineReview = {
      eventId, eventVersion, controlVersion, closesAt, supplementUntil, stayChangeUntil,
      previous: {closesAt, supplementUntil, stayChangeUntil: supplementUntil},
      endsAt: '2027-05-01T16:00:00Z', stayLocked: false,
      changed: ['stayChangeUntil'], applied: action === 'setDeadlines',
    };
    return Response.json(review);
  }});
  const target = {eventId, eventVersion, authorityId: eventId, controlVersion: eventVersion,
    closesAt:'2026-12-30T16:00:00.123456Z', supplementUntil:'2027-01-31T16:00:00Z',
    stayChangeUntil:'2027-03-31T16:00:00Z'};
  const preview = {...target, action:'previewDeadlines'} as const;
  const apply = {...target, action:'setDeadlines'} as const;
  expect(await admin.deadlines(preview)).toMatchObject({
    applied:false, closesAt:target.closesAt, previous:{closesAt:target.closesAt,stayChangeUntil:target.supplementUntil},
    stayLocked:false, changed:['stayChangeUntil'],
  });
  expect((await admin.deadlines(apply)).applied).toBe(true);
  const assigned: AnnualDeadlineCommand = {...preview, assignmentId:eventVersion};
  await admin.deadlines(assigned);
  await admin.deadlines({...assigned,action:'setDeadlines'});
  expect(sent).toEqual([preview,apply,assigned,{...assigned,action:'setDeadlines'}]);
  expect(me).not.toHaveProperty('deadlines');
});

it('scopes individual room creation and invitation management to one adult revision', async () => {
  const sent: unknown[] = [];
  const {me} = createRegistrationWindowsClient({...options, fetcher: async input => {
    const req = input as Request;
    expect(new URL(req.url).pathname).toBe('/gateway/api/operations/me/registrations/windows/query');
    expect(req.cache).toBe('no-store');
    sent.push(await req.json());
    return Response.json({revision:eventVersion,people:1,canInvite:true,canRevoke:false});
  }});
  const order = {eventId,entryId:eventVersion};
  const target = {subjectId:eventId,revision:eventVersion};
  const create = {...order,person:{...target,action:'stay',choice:'friends',create:true}} as const;
  await me.person(create);
  const actions = (['stayStatus','stayInvite','stayRevoke'] as const).map(action=>({...order,person:{...target,action}}));
  for (const action of actions) expect((await me.personStay(action)).people).toBe(1);
  expect(sent).toEqual([create,...actions]);
});

it('binds a household exit and a friend join to the reviewed room', async () => {
  const {me} = createRegistrationWindowsClient({...options, fetcher: async input => {
    const {stay} = await (input as Request).json();
    if (stay.action === 'preview') return Response.json({groupId:eventId,people:1,previewRevision:eventVersion});
    expect(stay).toMatchObject({previewRevision:eventVersion,leaveFamily:true});
    return Response.json({pending:{choice:'friends',waitReason:'host'}});
  }});
  const code='ABCDEFGHIJKLMNOP';
  const {previewRevision} = await me.stay({eventId,stay:{action:'preview',code}});
  const result = await me.stay({eventId,entryId:eventId,stay:{
    action:'change',revision:eventId,choice:'friends',code,previewRevision,leaveFamily:true,
  }});
  expect(result.pending?.waitReason).toBe('host');
});

it('reads only the selected emergency revision with a fresh roster proof', async () => {
  const body = {eventId,eventVersion,proofId:eventId,view:'roster' as const,
    emergency:{entryId:eventId,subjectId:eventVersion,revision:eventId}};
  const {admin,me} = createRegistrationWindowsClient({...options,fetcher:async input=>{
    const req = input as Request;
    expect(req.cache).toBe('no-store');
    expect(await req.json()).toEqual(body);
    return Response.json({eventId,eventVersion,...body.emergency,until:'2027-01-01',contact:null});
  }});
  expect((await admin.emergencyDetail(body)).contact).toBeNull();
  expect(me).not.toHaveProperty('emergencyDetail');
});

it('keeps existing ticket commands assignable alongside deferred roster reads', async () => {
  const {admin} = createRegistrationWindowsClient({...options,fetcher:async input=>{
    expect((await (input as Request).json()).itinerary.action).toBe('draft');
    return Response.json({});
  }});
  const request = {eventId,eventVersion,proofId:eventId,view:'tickets' as const,
    itinerary:{action:'draft' as const,operationId:eventVersion}};
  await admin.officeView(request);
});

it('keeps overseas roster visibility specific to each event, including older responses', async () => {
  const rows = [{canViewOverseas: true}, {canViewOverseas: false}, {}];
  const {admin} = createRegistrationWindowsClient({...options, fetcher: async () => Response.json({rows})});
  const result = await admin.query({});
  expect(result.rows.map(row => row.canViewOverseas)).toEqual([true, false, undefined]);
});

it('sends only scoped late registration commands on the existing staff endpoint', async () => {
  const body = {eventId,eventVersion,authorityId:eventId,assignmentId:eventVersion,action:'lateSearch' as const,email:'sample@example.test'};
  const {admin} = createRegistrationWindowsClient({...options,fetcher:async input=>{
    const request=input as Request;
    expect(request.url).toMatch(/windows\/agent$/);
    expect(await request.json()).toEqual(body);
    return Response.json({lateRows:[]});
  }});
  expect(await admin.lateRegistration(body)).toEqual({lateRows:[]});
});

it('reads flight settings with a scoped tickets proof and no passenger selection',async()=>{
  const binding={eventId,eventVersion,authorityId:eventId,proofId:eventVersion}
  const settings={kind:'flightSettings',eventId,eventVersion,until:'2027-04-01T10:00:00Z',flightChangesEnabled:true,flightGroups:[],flightSegments:[{id:eventId,default:true,direction:'back',airline:'Test',flight:'AA2',route:'KUL-TPE',date:'2027-04-08',time:'14:00',zone:'Asia/Kuala_Lumpur'}]}
  const {admin,me}=createRegistrationWindowsClient({...options,fetcher:async input=>{
    const req=input as Request
    expect(req.url).toMatch(/\/windows\/office-view$/)
    expect(req.cache).toBe('no-store')
    expect(await req.json()).toEqual({...binding,view:'tickets',ticketDesk:{action:'flightSettings',flightAware:true}})
    return Response.json(settings)
  }})
  expect(me).not.toHaveProperty('flightSettings')
  expect(await admin.flightSettings(binding)).toEqual(settings)
})

it('preserves the office Retry-After deadline for the single read scheduler',async()=>{
  const fetcher=vi.fn(async()=>Response.json({error:'limited'},{status:429,headers:{'Retry-After':'41'}}))
  const {admin}=createRegistrationWindowsClient({...options,fetcher})
  await expect(admin.flightSettings({eventId,eventVersion,authorityId:eventId,proofId:eventVersion}))
    .rejects.toMatchObject({status:429,retryAfter:'41'})
  expect(fetcher).toHaveBeenCalledOnce()
})
