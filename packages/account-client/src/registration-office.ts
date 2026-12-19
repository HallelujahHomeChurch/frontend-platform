import {AccountSessionError} from './account-request-error.js';
import type {DataRequestsOptions} from './data-requests.js';

type Action = 'roster' | 'tickets' | 'missing' | 'download';
export interface OfficeChallenge {
  eventId: string;
  eventVersion: string;
  action: Action;
  code: string;
}
type Transport = (path: string, options: DataRequestsOptions & {signal?: AbortSignal}) => Promise<unknown>;
const valid = (id: unknown): id is string => typeof id === 'string' && id !== '00000000-0000-0000-0000-000000000000' &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);

export function createRegistrationOfficeClient(send: Transport) {
  return {
    async challenge({eventId, eventVersion, action, code}: OfficeChallenge, signal?: AbortSignal): Promise<string> {
      signal?.throwIfAborted();
      if (!valid(eventId) || !valid(eventVersion) || !['roster','tickets','missing','download'].includes(action) ||
          typeof code !== 'string' || !/^\d{6}$/.test(code)) throw new TypeError('Invalid challenge');
      const result = await send('/admin/registrations/office-challenge', {
        method: 'POST', body: {eventId, eventVersion, action, code}, signal, cache: 'no-store', redirect: 'error', retry: false
      });
      signal?.throwIfAborted();
      if (!result || typeof result !== 'object' || Object.keys(result).length !== 1 || !Object.hasOwn(result,'proofId') ||
          !('proofId' in result) || !valid(result.proofId)) {
        throw new AccountSessionError(200, 'INVALID_RESPONSE', 'Verification unavailable', {decodeStage: 'schema'});
      }
      return result.proofId;
    }
  };
}
