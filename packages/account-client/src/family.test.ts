import {expect, it, vi} from 'vitest';
import {createAccountFamilyClient} from './index.js';

const requestId = 'aace8eca-2608-4d99-88b5-20d450a27a03';
const row = {requestId, state: 'pending', kind: 'child'};
it('uses separate private endpoints and never replays family decisions', async () => {
  const transport = vi.fn().mockResolvedValueOnce({items: [row]}).mockResolvedValueOnce({requestId, state: 'withdrawn'})
    .mockResolvedValueOnce({items: [{...row, applicantId: requestId}]}).mockResolvedValueOnce({requestId, state: 'rejected'});
  const api = createAccountFamilyClient(transport);
  expect((await api.listMyFamilyRequests()).items).toEqual([row]);
  await api.submitFamilyRequest({action: 'withdraw', requestId});
  await api.listFamilyRequests();
  await api.reviewFamilyRequest({action: 'reject', requestId, mfaCode: '123456'});
  expect(transport.mock.calls.map(([path]) => path)).toEqual(['/me/family/requests', '/me/family/requests', '/admin/family/requests', '/admin/family/requests']);
  for (const [, options] of transport.mock.calls) {
    expect(options).toMatchObject({cache: 'no-store', redirect: 'error', retry: false});
    expect(options.csrf).not.toBe(false);
  }
});
it('blocks malformed identities and staff metadata in member responses', async () => {
  for (const item of [{...row, applicantId: requestId}, {...row, state: 'typo'}, {...row, requestId: 'bad'}]) {
    await expect(createAccountFamilyClient(async () => ({items: [item]})).listMyFamilyRequests()).rejects.toThrow();
  }
});
it('rejects a receipt for a different family application', async () => {
  const api = createAccountFamilyClient(async () => ({requestId, state: 'pending'}));
  await expect(api.submitFamilyRequest({
    action: 'apply', kind: 'child', requestId: 'c9a0863d-fea1-450f-9cf4-8706ac779abb'
  })).rejects.toThrow();
});
it('accepts a later decision returned for the same application key', async () => {
  const api = createAccountFamilyClient(async () => ({requestId, state: 'withdrawn'}));
  expect((await api.submitFamilyRequest({action: 'apply', kind: 'elder', requestId})).state).toBe('withdrawn');
});

it('separates mutual links from no-account requests and rejects injected identities', async () => {
  const member = {linkId: requestId, state: 'linked', autoJoin: true, mutualAutoJoin: false};
  const transport = vi.fn().mockResolvedValueOnce({items: [member]}).mockResolvedValueOnce({ok: true})
    .mockResolvedValueOnce({items: [{...member, ownerId: requestId}]});
  const client = createAccountFamilyClient(transport);
  expect((await client.listFamilyLinks()).items).toEqual([member]);
  await client.changeFamilyLink({action: 'disable', linkId: requestId});
  expect(transport).toHaveBeenLastCalledWith('/me/family/links', expect.objectContaining({retry: false, method: 'POST', cache: 'no-store'}));
  await expect(client.listFamilyLinks()).rejects.toThrow();
});

it('keeps family email targeting out of URLs and rejects directory information', async () => {
  const transport = vi.fn().mockResolvedValue({ok:true});
  const client = createAccountFamilyClient(transport);
  const invite = {action:'invite_email', email:'member@example.invalid'} as const;
  await expect(client.changeFamilyLink(invite)).resolves.toEqual({ok:true});
  expect(transport).toHaveBeenCalledWith('/me/family/links', {
    method:'POST', body:invite, cache:'no-store', retry:false, redirect:'error',
  });
  await client.changeFamilyLink({action:'withdraw_email'});
  transport.mockResolvedValueOnce({ok:true, displayName:'private'});
  await expect(client.changeFamilyLink(invite)).rejects.toThrow();
});

it('passes an explicit sharing choice only on a directed invitation or confirmation', async () => {
  const transport = vi.fn().mockResolvedValue({ok: true});
  const client = createAccountFamilyClient(transport);
  for (const action of [
    {action: 'invite_email', email: 'member@example.invalid'},
    {action: 'confirm', linkId: requestId},
  ] as const) {
    for (const body of [action, {...action, shareContact: true}, {...action, shareContact: false}]) {
      await expect(client.changeFamilyLink(body)).resolves.toEqual({ok: true});
      expect(transport).toHaveBeenLastCalledWith('/me/family/links', {
        method: 'POST', body, cache: 'no-store', retry: false, redirect: 'error',
      });
    }
  }
});

it('rejects misplaced or malformed contact consent before calling the transport', async () => {
  const transport = vi.fn().mockResolvedValue({ok: true});
  const client = createAccountFamilyClient(transport);
  for (const command of [
    {action: 'invite'}, {action: 'accept', code: 'unused'}, {action: 'withdraw_email'},
    {action: 'enable', linkId: requestId}, {action: 'disable', linkId: requestId}, {action: 'remove', linkId: requestId},
  ] as const) {
    const body = {...command, shareContact: true};
    // @ts-expect-error A stale payload from a previous form must not grant contact sharing.
    await expect(client.changeFamilyLink(body)).rejects.toThrow(TypeError);
  }
  // @ts-expect-error Do not coerce a string from form state to a consent decision.
  await expect(client.changeFamilyLink({action: 'confirm', linkId: requestId, shareContact: 'false'})).rejects.toThrow(TypeError);
  expect(transport).not.toHaveBeenCalled();
});

it('distinguishes the sender’s description from my own label and accepts older lists', async () => {
  const item = {linkId: requestId, state:'linked', autoJoin:false, mutualAutoJoin:false};
  const relationships = {[requestId]:'mother'};
  const send = vi.fn().mockResolvedValueOnce({items:[{...item,state:'confirm'}], relationships})
    .mockResolvedValueOnce({items:[item],relationships})
    .mockResolvedValueOnce({items:[] ,relationships})
    .mockResolvedValueOnce({items:[item], relationships:{[requestId]:'other:  '}})
    .mockResolvedValue({ok:true});
  const api = createAccountFamilyClient(send);
  expect((await api.listFamilyLinks()).items[0]).toEqual({...item,state:'confirm',invitedAs:'mother'});
  expect((await api.listFamilyLinks()).items[0]).toEqual({...item,relationship:'mother'});
  await expect(api.listFamilyLinks()).rejects.toThrow();
  await expect(api.listFamilyLinks()).rejects.toThrow();
  await expect(api.changeFamilyLink({action:'relationship',linkId:requestId,relationship:'other:阿姨'})).resolves.toEqual({ok:true});
  await expect(api.changeFamilyLink({action:'relationship',linkId:requestId,relationship:'other:'})).rejects.toThrow();
});

it('limits opt-in nickname lookup and passes only the selected token back', async () => {
  const candidate = {token:requestId,nickname:'小安',maskedEmail:'a***@e***'};
  const transport = vi.fn().mockResolvedValueOnce({matches:[candidate]}).mockResolvedValueOnce({ok:true})
    .mockResolvedValueOnce({matches:[{...candidate,maskedEmail:'a@example.invalid'}]});
  const api = createAccountFamilyClient(transport);
  await expect(api.searchFamily('小')).rejects.toThrow();
  expect(transport).not.toHaveBeenCalled();
  expect(await api.searchFamily('小安')).toEqual([candidate]);
  expect(transport).toHaveBeenCalledWith('/me/family/links',expect.objectContaining({method:'POST',body:{action:'search',query:'小安'},cache:'no-store'}));
  await api.changeFamilyLink({action:'invite_choice',token:requestId,relationship:'mother',shareContact:true});
  await expect(api.searchFamily('小安')).rejects.toThrow();
});

it('reads masked sent invitations separately and withdraws one receipt',async()=>{
  const sent={id:requestId,maskedEmail:'a***@b***',expiresAt:'2030-04-01T00:00:00Z',relationship:'mother'};
  const transport=vi.fn().mockResolvedValueOnce({matches:[]}).mockResolvedValueOnce({items:[],outgoing:[sent]})
    .mockResolvedValueOnce({ok:true}).mockResolvedValueOnce({items:[],outgoing:[{...sent,maskedEmail:'a@b.example'}]});
  const api=createAccountFamilyClient(transport);
  await api.searchFamily('ab@ex');
  expect(transport).toHaveBeenCalledWith('/me/family/links',expect.objectContaining({body:{action:'search',query:'ab@ex'}}));
  expect((await api.listFamilyLinks()).items[0]).toMatchObject({state:'waiting',outgoing:true,displayName:'a***@b***',relationship:'mother'});
  await api.changeFamilyLink({action:'withdraw_sent',linkId:requestId});
  await expect(api.listFamilyLinks()).rejects.toThrow();
});

it('declines only an incoming invitation, never sends a general unlink command',async()=>{
  const transport=vi.fn().mockResolvedValue({ok:true});
  await createAccountFamilyClient(transport).changeFamilyLink({action:'decline',linkId:requestId});
  expect(transport).toHaveBeenCalledWith('/me/family/links',expect.objectContaining({body:{action:'decline',linkId:requestId}}));
});
