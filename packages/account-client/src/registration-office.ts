import {AccountSessionError} from './account-request-error.js';
import type {DataRequestsOptions} from './data-requests.js';

type Action = 'roster' | 'tickets' | 'missing' | 'download';
type Passenger = {entryId: string; subjectId: string; snapshotId: string};
export type OfficeChallenge = {
  authorityId?: string;
  assignmentId?: string;
  eventId: string;
  eventVersion: string;
} & ({action: Action} | (Passenger & ({action: 'inspect'} | {action: 'confirm'; inspectionId: string})));
type Transport = (path: string, options: DataRequestsOptions & {signal?: AbortSignal}) => Promise<unknown>;
const valid = (id: unknown): id is string => typeof id === 'string' && id !== '00000000-0000-0000-0000-000000000000' &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);

export function createRegistrationOfficeClient(send: Transport) {
  return {
    async challenge(input: OfficeChallenge, signal?: AbortSignal): Promise<string> {
      const {eventId, eventVersion, action} = input;
      const scope = {
        ...(input.authorityId !== undefined ? {authorityId:input.authorityId} : {}),
        ...(input.assignmentId !== undefined ? {assignmentId:input.assignmentId} : {})
      };
      if ((input.assignmentId && !input.authorityId) || !Object.values(scope).every(valid)) throw new TypeError('Invalid authority');
      const person = input.action === 'inspect' || input.action === 'confirm'
        ? {entryId: input.entryId, subjectId: input.subjectId, snapshotId: input.snapshotId,
          ...(input.action === 'confirm' ? {inspectionId: input.inspectionId} : {})} : {};
      if (!Object.values(person).every(valid)) throw new TypeError('Invalid challenge');
      signal?.throwIfAborted();
      if (!valid(eventId) || !valid(eventVersion) || !['roster','tickets','missing','download','inspect','confirm'].includes(action)) throw new TypeError('Invalid challenge');
      const result = await send('/admin/registrations/office-challenge', {
        method: 'POST', body: {eventId, eventVersion, action, ...scope, ...person}, signal, cache: 'no-store', redirect: 'error', retry: false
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
