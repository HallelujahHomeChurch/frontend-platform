import {AccountSessionError} from './account-request-error.js';
import type {DataRequestsTransport} from './data-requests.js';

export type FamilyKind = 'child' | 'elder' | 'claim';
export interface FamilyReceipt {
  requestId: string;
  state: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  subjectId?: string;
}
export interface FamilyRequest extends FamilyReceipt {
  kind: FamilyKind;
  applicantId?: string;
  basicVersion?: string;
  targetVersion?: string;
}
export type FamilyInput =
  | {action: 'apply'; requestId: string; kind: 'child' | 'elder'}
  | {action: 'apply'; requestId: string; kind: 'claim'; subjectId: string}
  | {action: 'withdraw'; requestId: string};
export type FamilyReviewInput = {requestId: string; mfaCode: string} & (
  | {action: 'reject'}
  | {action: 'approve'; evidence: 'dependent_verified' | 'claimant_verified'; basicVersion?: string; targetVersion?: string}
);

function invalid(): never {
  throw new AccountSessionError(200, 'INVALID_RESPONSE', 'Family response is unavailable', {decodeStage: 'schema'});
}
function uuid(v: unknown) {
  return typeof v === 'string' && v !== '00000000-0000-0000-0000-000000000000' &&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v);
}
function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
function receipt(v: unknown, extra: string[] = []): FamilyReceipt {
  if (!record(v) || Object.keys(v).some(k => !['requestId', 'state', 'subjectId', ...extra].includes(k)) ||
      !uuid(v.requestId) || !['pending', 'approved', 'rejected', 'withdrawn'].some(state => state === v.state) ||
      ('subjectId' in v && !uuid(v.subjectId))) invalid();
  return v as unknown as FamilyReceipt;
}

export function createAccountFamilyClient(transport: DataRequestsTransport) {
  const mine = '/me/family/requests';
  const staff = '/admin/family/requests';
  const options = {cache: 'no-store', redirect: 'error', retry: false} as const;
  async function list(path: string): Promise<{items: FamilyRequest[]}> {
    const value = await transport(path, {...options, method: 'GET'});
    if (!record(value) || !Array.isArray(value.items)) invalid();
    const keys = path === staff ? ['applicantId', 'basicVersion', 'targetVersion'] : [];
    const items = value.items.map((row: unknown) => {
      if (!record(row) || !['child', 'elder', 'claim'].some(k => k === row.kind) ||
          (path === staff && !uuid(row.applicantId)) || keys.some(k => k in row && !uuid(row[k]))) invalid();
      return receipt(row, ['kind', ...keys]) as FamilyRequest;
    });
    return {items};
  }
  async function write(path: string, body: FamilyInput | FamilyReviewInput) {
    const result = receipt(await transport(path, {...options, method: 'POST', body}));
    if (result.requestId !== body.requestId) invalid();
    if (body.action !== 'apply' && result.state !== ({withdraw: 'withdrawn', approve: 'approved', reject: 'rejected'} as const)[body.action]) invalid();
    return result;
  }
  return {
    listMyFamilyRequests: () => list(mine),
    submitFamilyRequest: (input: FamilyInput) => write(mine, input),
    listFamilyRequests: () => list(staff),
    reviewFamilyRequest: (input: FamilyReviewInput) => write(staff, input)
  };
}
export type AccountFamilyClient = ReturnType<typeof createAccountFamilyClient>;
