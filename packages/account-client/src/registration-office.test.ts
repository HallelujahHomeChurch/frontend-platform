import {expect, it, vi} from 'vitest';
import {createRegistrationOfficeClient} from './index.js';

it('requests a purpose-bound proof without an OTP, omits extra fields and fails closed', async () => {
  const proofId = 'aace8eca-2608-4d99-88b5-20d450a27a03';
  const send = vi.fn().mockResolvedValueOnce({proofId}).mockResolvedValueOnce({proofId, name: 'private'});
  const input = {authorityId: crypto.randomUUID(), eventId: proofId, eventVersion: proofId, action: 'tickets' as const};
  const api = createRegistrationOfficeClient(send);
  const extra = {...input, actor: 'forged', code: 'discard'};
  await expect(api.challenge(extra)).resolves.toBe(proofId);
  expect(send).toHaveBeenCalledWith('/admin/registrations/office-challenge', expect.objectContaining({
    method: 'POST', body: input, retry: false, redirect: 'error', cache: 'no-store'
  }));
  await expect(api.challenge(input)).rejects.toThrow();
  await expect(api.challenge({...input, eventVersion: 'bad'})).rejects.toThrow();
  await expect(api.challenge(input,AbortSignal.abort())).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(2);
});

it('requires the inspected document and its proof for confirmation', async () => {
  const id = () => crypto.randomUUID();
  const send = vi.fn().mockResolvedValue({proofId: id()});
  const input = {authorityId:id(), action:'confirm' as const, eventId:id(), eventVersion:id(), entryId:id(),
    subjectId:id(), snapshotId:id(), inspectionId:id()};
  const api = createRegistrationOfficeClient(send);
  await expect(api.challenge({...input, inspectionId:''})).rejects.toThrow();
  await expect(api.challenge({...input, snapshotId:''})).rejects.toThrow();
  await api.challenge(input);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][1].body).toEqual(input);
});

it('binds the actor generation and optional assignment without accepting a detached assignment', async () => {
  const id = () => crypto.randomUUID();
  const send = vi.fn().mockResolvedValue({proofId:id()});
  const api = createRegistrationOfficeClient(send);
  const input = {eventId:id(),eventVersion:id(),authorityId:id(),assignmentId:id(),action:'download' as const};
  await api.challenge(input);
  expect(send.mock.calls[0][1].body).toEqual(input);
  await expect(api.challenge({...input,authorityId:''})).rejects.toThrow();
  await expect(api.challenge(JSON.parse(JSON.stringify({...input,authorityId:undefined,assignmentId:undefined})))).rejects.toThrow();
  await expect(api.challenge({...input,assignmentId:'invalid'})).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
});
