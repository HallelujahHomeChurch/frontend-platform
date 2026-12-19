import {expect, it, vi} from 'vitest';
import {createRegistrationOfficeClient} from './index.js';

it('keeps each code in a single purpose-bound body, omits extra fields and fails closed', async () => {
  const proofId = 'aace8eca-2608-4d99-88b5-20d450a27a03';
  const send = vi.fn().mockResolvedValueOnce({proofId}).mockResolvedValueOnce({proofId, name: 'private'});
  const input = {eventId: proofId, eventVersion: proofId, action: 'tickets' as const, code: '012345'};
  const api = createRegistrationOfficeClient(send);
  const extra = {...input, actor: 'forged'};
  await expect(api.challenge(extra)).resolves.toBe(proofId);
  expect(send).toHaveBeenCalledWith('/admin/registrations/office-challenge', expect.objectContaining({
    method: 'POST', body: input, retry: false, redirect: 'error', cache: 'no-store'
  }));
  await expect(api.challenge(input)).rejects.toThrow();
  await expect(api.challenge({...input, code: '123'})).rejects.toThrow();
  await expect(api.challenge(input,AbortSignal.abort())).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(2);
});
