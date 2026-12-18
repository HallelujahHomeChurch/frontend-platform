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
