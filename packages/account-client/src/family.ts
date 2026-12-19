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

export const familyRelationships = [
  'father','mother','spouse','son','daughter','olderBrother','olderSister','youngerBrother','youngerSister',
  'grandfather','grandmother','maternalGrandfather','maternalGrandmother','grandson','granddaughter','daughtersSon','daughtersDaughter',
] as const;
export type FamilyRelationship = typeof familyRelationships[number] | `other:${string}`;
export function isFamilyRelationship(value: unknown): value is FamilyRelationship {
  if (typeof value !== 'string') return false;
  if (familyRelationships.some(term => term === value)) return true;
  const custom = value.slice(6);
  return value.startsWith('other:') && custom.trim() === custom && [...custom].length > 0 &&
    [...custom].length <= 32 && !/[^\p{L}\p{M}\p{N}\p{P}\p{S} ]/u.test(custom);
}

export interface FamilyMatch {token: string; nickname: string; maskedEmail: string}
export type FamilyLinkInput =
  | {action: 'discoverability'; discoverable: boolean; shareContact?: never}
  | {action: 'invite_choice'; token: string; shareContact?: boolean; relationship?: FamilyRelationship}
  | {action: 'relationship'; linkId: string; relationship: FamilyRelationship | 'unset'; shareContact?: never}
  | {action: 'invite_email'; email: string; shareContact?: boolean; relationship?: FamilyRelationship}
  | {action: 'confirm'; linkId: string; shareContact?: boolean; relationship?: FamilyRelationship}
  | {action: 'invite'; shareContact?: never}
  | {action: 'withdraw_sent'; linkId:string; shareContact?:never}
  | {action: 'withdraw_email'; shareContact?: never}
  | {action: 'accept'; code: string; shareContact?: never}
  | {action: 'decline' | 'remove' | 'enable' | 'disable'; linkId: string; shareContact?: never};
export interface FamilyLink {
  outgoing?: true;
  maskedEmail?: string;
  linkId: string;
  state: 'invited' | 'waiting' | 'confirm' | 'linked';
  displayName?: string;
  relationship?: FamilyRelationship;
  invitedAs?: FamilyRelationship;
  expiresAt?: string;
  autoJoin: boolean;
  mutualAutoJoin: boolean;
}
export interface FamilyLinkResult {linkId?: string; code?: string; expiresAt?: string; ok?: boolean}

function readLink(value: unknown): FamilyLink {
  if (!record(value) || Object.keys(value).some(k => !['linkId','state','displayName','expiresAt','autoJoin','mutualAutoJoin'].includes(k)) ||
      !uuid(value.linkId) || !['invited','waiting','confirm','linked'].some(state => value.state === state) ||
      ('displayName' in value && typeof value.displayName !== 'string') ||
      ('expiresAt' in value && (typeof value.expiresAt !== 'string' || !Number.isFinite(Date.parse(value.expiresAt)))) ||
      typeof value.autoJoin !== 'boolean' || typeof value.mutualAutoJoin !== 'boolean' ||
      (value.mutualAutoJoin && !value.autoJoin) || (value.autoJoin && value.state !== 'linked')) invalid();
  return value as unknown as FamilyLink;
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
    async searchFamily(query: string): Promise<FamilyMatch[]> {
      const text = query.trim();
      if ([...text].length < 2 || [...text].length > 254 || /[\p{Cc}]/u.test(text)) throw new TypeError('Invalid family search');
      const response = await transport('/me/family/links', {...options, method:'POST', body:{action:'search',query:text}});
      if (!record(response) || !Array.isArray(response.matches) || response.matches.length > 5) invalid();
      return response.matches.map((item: unknown) => {
        if (!record(item) || Object.keys(item).length !== 3 || !uuid(item.token) ||
          typeof item.nickname !== 'string' || !item.nickname.trim() || item.nickname.includes('@') ||
          typeof item.maskedEmail !== 'string' || !/^[^@\s]\*{3}@[^@\s]\*{3}$/u.test(item.maskedEmail)) invalid();
        return item as unknown as FamilyMatch;
      });
    },
    async listFamilyLinks(): Promise<{items: FamilyLink[]; discoverable?: boolean}> {
      const response = await transport('/me/family/links', {...options, method: 'GET'});
      if (!record(response) || !Array.isArray(response.items)) invalid();
      const items: FamilyLink[] = response.items.map(readLink);
      if (response.relationships !== undefined) {
        if (!record(response.relationships)) invalid();
        const links = new Map(items.map(item => [item.linkId, item]));
        for (const [id, term] of Object.entries(response.relationships)) {
          const item = links.get(id);
          if (!item || !isFamilyRelationship(term)) invalid();
          if (item.state === 'linked') item.relationship = term;
          else if (item.state === 'confirm') item.invitedAs = term;
          else invalid();
        }
      }
      if (response.discoverable !== undefined && typeof response.discoverable !== 'boolean') invalid();
      // Sender receipts are separate from real link IDs and never grant contact access.
      if (response.outgoing !== undefined) {
        if (!Array.isArray(response.outgoing)) invalid();
        const ids = new Set(items.map(item => item.linkId));
        for (const sent of response.outgoing) {
          if (!record(sent) || Object.keys(sent).some(k=>!['id','nickname','maskedEmail','relationship','expiresAt'].includes(k)) ||
              !uuid(sent.id) || ids.has(sent.id as string) ||
              typeof sent.maskedEmail !== 'string' || !/^[^@\s]\*{3}@[^@\s]\*{3}$/u.test(sent.maskedEmail) ||
              (sent.nickname !== undefined && (typeof sent.nickname !== 'string' || !sent.nickname.trim() || sent.nickname.includes('@'))) ||
              (sent.relationship !== undefined && !isFamilyRelationship(sent.relationship)) ||
              typeof sent.expiresAt !== 'string' || !Number.isFinite(Date.parse(sent.expiresAt))) invalid();
          ids.add(sent.id as string);
          items.push({linkId:sent.id as string, state:'waiting', outgoing:true,
            displayName:sent.nickname ?? sent.maskedEmail, maskedEmail:sent.maskedEmail,
            expiresAt:sent.expiresAt, relationship:sent.relationship, autoJoin:false, mutualAutoJoin:false});
        }
      }
      return response.discoverable === undefined ? {items} : {items,discoverable:response.discoverable};
    },
    async changeFamilyLink(input: FamilyLinkInput): Promise<FamilyLinkResult> {
      if (input.action === 'invite_choice' && !uuid(input.token)) throw new TypeError('Invalid family choice');
      if (input.action === 'relationship' || 'relationship' in input) {
        if (!['relationship','invite_email','invite_choice','confirm'].includes(input.action) ||
            !(input.action === 'relationship' && input.relationship === 'unset') && !isFamilyRelationship(input.relationship)) {
          throw new TypeError('Invalid family relationship');
        }
      }
      if (input.shareContact !== undefined &&
          (typeof input.shareContact !== 'boolean' || (input.action !== 'invite_email' && input.action !== 'invite_choice' && input.action !== 'confirm'))) {
        throw new TypeError('Invalid family contact sharing choice');
      }
      const value = await transport('/me/family/links', {...options, method: 'POST', body: input});
      if (!record(value)) invalid();
      if (input.action !== 'invite') {
        if (value.ok !== true || Object.keys(value).length !== 1) invalid();
        return {ok:true};
      }
      if (!uuid(value.linkId) || typeof value.code !== 'string' || !/^[A-Z2-7]{20}$/.test(value.code) ||
          typeof value.expiresAt !== 'string' || !Number.isFinite(Date.parse(value.expiresAt)) || Object.keys(value).length !== 3) invalid();
      return {linkId: String(value.linkId), code:value.code, expiresAt:value.expiresAt};
    },
    listMyFamilyRequests: () => list(mine),
    submitFamilyRequest: (input: FamilyInput) => write(mine, input),
    listFamilyRequests: () => list(staff),
    reviewFamilyRequest: (input: FamilyReviewInput) => write(staff, input)
  };
}
export type AccountFamilyClient = ReturnType<typeof createAccountFamilyClient>;
