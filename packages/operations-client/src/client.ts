import createClient from 'openapi-fetch';
import {registrationWindows} from './registration-windows.js';
import type {components, operations, paths} from './generated.js';
import type {OperationsAccessSnapshot} from './access.js';

type Schemas = components['schemas'];
// openapi-typescript erases the required-only branches of this schema's oneOf.
export type RegistrationCheckInInput = Schemas['RegistrationCheckInRequest'] & (
  | {code: string; personId?: never}
  | {personId: string; code?: never}
);
export type ResourceSearchQuery = operations['searchMyReservableResources']['parameters']['query'];
export type ResourceSearchPage = Schemas['ResourceSearchPage'];
export type BookingQueueQuery = NonNullable<operations['listBookingQueue']['parameters']['query']>;
export type BookingQueue = Schemas['BookingQueue'];
export type BookingQueueItem = Schemas['BookingQueueItem'];
export type BookingQueueCounts = Schemas['BookingQueueCounts'];
export type ResourceReservationQuery = NonNullable<operations['listResourceReservations']['parameters']['query']>;
export type ResourceReservation = Schemas['ResourceReservation'];
export type BookingRescheduleInput = Schemas['BookingRescheduleInput'];
export type ConfirmHandoffInput = operations['confirmAdminVehicleHandoff']['requestBody']['content']['application/json'];
export type NotifyAffectedInput = Schemas['NotifyAffectedInput'];
export type NotifyAffectedResult = Schemas['NotifyAffectedResult'];
export type BookingWrite = {
  reservationId: string;
  version: number;
  idempotencyKey: string;
};

function bookingHeaders({version, idempotencyKey}: BookingWrite) {
  return {'If-Match': `"${version}"`, 'Idempotency-Key': idempotencyKey};
}

function searchOptions(query: ResourceSearchQuery, signal?: AbortSignal) {
  return {
    params: {query}, signal, cache: 'no-store',
    // Operations accepts equipment as one comma-separated value.
    querySerializer: {array: {style: 'form', explode: false}}
  } as const;
}

export class OperationsApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly retryAfter?: string;
  readonly question?: string;
  readonly person?: number;

  constructor(status: number, code?: string, message = 'Operations request failed', retryAfter?: string) {
    super(message);
    this.name = 'OperationsApiError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

// Registration URLs only accept canonical, server-issued path keys.
// Keep replay identifiers and all participant data in the POST body.
function registrationParams<T extends Record<string, string>>(path: T, signal?: AbortSignal) {
  for (const id of Object.values(path)) {
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id) || id === '00000000-0000-0000-0000-000000000000') {
      throw new OperationsApiError(400, 'invalid_registration');
    }
  }
  return {params: {path}, signal, redirect: 'error', cache: 'no-store'} as const;
}

const publicEventPath = '/api/operations/registrations/pages';

const guestPath = '/api/operations/registrations/guest';

async function anonymousGuest(request: Request): Promise<Request> {
  return new Request(request.url, {
    method: 'POST', signal: request.signal, body: await request.text(),
    headers: {Accept:'application/json','Content-Type':'application/json'},
    credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error'
  });
}

function anonymousPage(request: Request): Request {
  return new Request(request.url, {
    method: 'GET', headers: {Accept: 'application/json'}, signal: request.signal,
    credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error'
  });
}

export function createPublicRegistrationClient(options: {baseUrl: string; fetcher?: typeof fetch}) {
  const baseUrl = absoluteBaseUrl(options.baseUrl);
  const fetcher = options.fetcher ?? fetch;
  const publicApi = createClient<paths>({baseUrl, fetch: async input => {
    const incoming = new Request(input);
    if (incoming.method === 'GET') return fetcher(anonymousPage(incoming));
    if (incoming.method !== 'POST' || incoming.url !== baseUrl + guestPath) throw new OperationsApiError(400, 'invalid_registration');
    return fetcher(await anonymousGuest(incoming));
  }});
  async function read<T>(result: {data?: T; response: Response}): Promise<T> {
    if (!result.response.ok) throw new OperationsApiError(result.response.status);
    if (!result.data) throw new OperationsApiError(502, 'invalid_response');
    return result.data;
  }
  return {
    async guest(body: Schemas['RegistrationGuestCommand'], signal?: AbortSignal): Promise<Schemas['RegistrationGuestResult']> {
      registrationParams({link:body.link});
      const result = await read(await publicApi.POST(guestPath, {body,signal}));
      if (result.submissionEnabled !== false) throw new OperationsApiError(502, 'invalid_response');
      return result;
    },
    async list(signal?: AbortSignal): Promise<Schemas['RegistrationPages']> {
      return read(await publicApi.GET(publicEventPath, {signal}));
    },
    async home(signal?: AbortSignal): Promise<Schemas['RegistrationPages']> {
      return read(await publicApi.GET('/api/operations/registrations/pages/home', {signal}));
    },
    async page(link: string, signal?: AbortSignal): Promise<Schemas['RegistrationPage']> {
      return read(await publicApi.GET('/api/operations/registrations/pages/{link}', registrationParams({link}, signal)));
    }
  };
}

export type OperationsClientOptions = {
  baseUrl: string;
  getAccessToken: () => Promise<string | null>;
  refreshAfterUnauthorized: (rejectedToken: string) => Promise<string | null>;
  fetcher?: typeof fetch;
};

export function createRegistrationWindowsClient(options: OperationsClientOptions) {
  const {raw, unwrap} = operationsTransport(options);
  return registrationWindows(raw, unwrap, workbook);
}

function operationsTransport(options: OperationsClientOptions) {
  const fetcher = options.fetcher ?? fetch;
  const baseUrl = absoluteBaseUrl(options.baseUrl);
  const visitorBookingPrefix = baseUrl + '/api/operations/booking/';
  const authenticatedFetch: typeof fetch = async (input, init) => {
    const incoming = input instanceof Request && !init ? input : new Request(input, init);
    if (incoming.url === baseUrl + guestPath) return fetcher(await anonymousGuest(incoming));
    if (incoming.url.startsWith(baseUrl + guestPath)) throw new OperationsApiError(400, 'invalid_registration');
    const publicPages = baseUrl + publicEventPath;
    if (incoming.url === publicPages || incoming.url.startsWith(publicPages + '/') || incoming.url.startsWith(publicPages + '?')) {
      return fetcher(anonymousPage(incoming));
    }
    if (incoming.url.startsWith(visitorBookingPrefix)) {
      return fetcher(new Request(withToken(incoming, null), {credentials: 'omit'}));
    }
    const token = await options.getAccessToken();
    const request = withToken(incoming, token);
    const response = await fetcher(request.clone());
    // A step-up proof is single-use. Never replay it during token renewal.
    if (incoming.url.startsWith(baseUrl + '/api/admin/operations/registrations/windows/') && !incoming.url.endsWith('/query')) return response;
    if (response.status !== 401 || !token) return response;

    const refreshed = await options.refreshAfterUnauthorized(token);
    // A renewed session may re-read the request, never submit a decision on the reviewer's behalf.
    const decision = incoming.method === 'POST' && /^\/api\/admin\/operations\/church-memberships\/[^/]+\/(approve|reject|cancel)$/.test(incoming.url.slice(baseUrl.length));
    if (!refreshed || decision) return response;
    return fetcher(withToken(request, refreshed));
  };
  const raw = createClient<paths>({
    baseUrl,
    fetch: authenticatedFetch
  });

  raw.use({
    onRequest({options, request, schemaPath}) {
      if (absoluteBaseUrl(options.baseUrl) !== baseUrl || !request.url.startsWith(baseUrl + '/') ||
          (schemaPath === guestPath && (request.url !== baseUrl + guestPath || request.method !== 'POST'))) {
        throw new OperationsApiError(400, 'invalid_registration');
      }
    }
  });

  async function unwrap<T>(request: Promise<{data?: T; error?: unknown; response: Response}>): Promise<T> {
    const result = await request;
    if (result.error !== undefined || !result.response.ok) throw await apiError(result.response, result.error);
    if (result.data === undefined) throw new OperationsApiError(result.response.status, 'invalid_response');
    return result.data;
  }

  return {raw, unwrap};
}

async function workbook(result: {data?: Blob; error?: unknown; response: Response}): Promise<Blob> {
  if (!result.response.ok) throw await apiError(result.response, result.error);
  const type = result.response.headers.get('content-type')?.split(';')[0];
  if (type !== 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' || !result.data?.size) {
    throw new OperationsApiError(502, 'invalid_response');
  }
  // XLSX is a ZIP container. Reject error pages even when the media type is wrong upstream.
  const header = new Uint8Array(await result.data.slice(0, 4).arrayBuffer());
  if (header[0] !== 0x50 || header[1] !== 0x4b || header[2] !== 3 || header[3] !== 4) {
    throw new OperationsApiError(502, 'invalid_response');
  }
  return result.data;
}

export function createOperationsClient(options: OperationsClientOptions) {
  const {raw, unwrap} = operationsTransport(options);

  return {
    raw,
    async registrationHandoff(eventId: string, body: Schemas['RegistrationHandoffRequest'], signal?: AbortSignal): Promise<Schemas['RegistrationHandoffStatus']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/handoff', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async registrationHandoffDownload(eventId: string, body: Schemas['RegistrationHandoffDownloadRequest'], signal?: AbortSignal): Promise<Blob> {
      const result = await raw.POST('/api/admin/operations/registrations/events/{eventId}/handoff/download', {
        ...registrationParams({eventId}, signal), body, parseAs: 'blob'
      });
      return workbook(result);
    },
    async registrationReportDownload(eventId: string, body: Schemas['RegistrationReportDownloadRequest'], signal?: AbortSignal): Promise<Blob> {
      const result = await raw.POST('/api/admin/operations/registrations/events/{eventId}/reports/download', {
        ...registrationParams({eventId}, signal), body, parseAs: 'blob'
      });
      return workbook(result);
    },
    async registrationReportPreview(eventId: string, body: Schemas['RegistrationReportPreviewRequest'], signal?: AbortSignal): Promise<Schemas['RegistrationReportPreview']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/reports/preview', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async registrationReportSummary(eventId: string, body: Schemas['RegistrationReportSummaryRequest'], signal?: AbortSignal): Promise<Schemas['RegistrationReportSummary']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/reports/summary', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async listRegistrationForms(body: Schemas['RegistrationFormQuery'], signal?: AbortSignal): Promise<Schemas['RegistrationFormList']> {
      return unwrap(raw.POST('/api/operations/me/registrations/forms/query', {
        signal, redirect: 'error', cache: 'no-store', body
      }));
    },
    async reviewRegistrationForm(eventId: string, body: Schemas['RegistrationFormReviewRequest'], signal?: AbortSignal): Promise<Schemas['RegistrationFormReview']> {
      const result = await raw.POST('/api/operations/me/registrations/events/{eventId}/forms/review', {
        ...registrationParams({eventId}, signal), body
      });
      if (!result.response.ok || !result.data) {
        const issue = result.error as Partial<Schemas['RegistrationFormIssue']> | undefined;
        const status = result.response.status;
        if (status === 422 && issue && typeof issue.error === 'string' &&
            ['invalid_answer', 'required_answer', 'hidden_answer'].includes(issue.error)) {
          const location: {question?: string; person?: number} = {};
          if (typeof issue.question === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(issue.question)) {
            location.question = issue.question;
          }
          if (typeof issue.person === 'number' && Number.isInteger(issue.person) && issue.person >= -1 && issue.person < body.subjects.length) {
            location.person = issue.person;
          }
          throw Object.assign(new OperationsApiError(status, issue.error), location);
        }
        throw new OperationsApiError(result.response.ok ? 502 : status, 'invalid_review');
      }
      return result.data;
    },
    async manageRegistrationSurface(eventId: string, body: Schemas['RegistrationSurfaceRequest'], signal?: AbortSignal): Promise<Schemas['RegistrationSurface']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/surface', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async manageRegistrationProgram(eventId: string, body: Schemas['RegistrationProgramRequest'], signal?: AbortSignal): Promise<Schemas['RegistrationProgram']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/program', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async manageRegistrationCompanions(eventId: string, body: Schemas['RegistrationCompanionDeskCommand'], signal?: AbortSignal): Promise<Schemas['RegistrationCompanionList']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/companions', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async myRegistrationCompanions(eventId: string, body: Schemas['RegistrationCompanionCommand'], signal?: AbortSignal): Promise<Schemas['RegistrationCompanions']> {
      return unwrap(raw.POST('/api/operations/me/registrations/events/{eventId}/companions', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async manageRegistrationTravel(eventId: string, body: Schemas['RegistrationTravelCommand'], signal?: AbortSignal): Promise<Schemas['RegistrationTravelPage']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/travel', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async myRegistrationPreferences(eventId: string, body: Schemas['RegistrationPreferenceCommand'], signal?: AbortSignal): Promise<Schemas['RegistrationPreferences']> {
      return unwrap(raw.POST('/api/operations/me/registrations/events/{eventId}/preferences', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async changeRegistrationGroups(eventId: string, body: Schemas['RegistrationGroupChangeRequest'], signal?: AbortSignal): Promise<Schemas['RegistrationGroupResult']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/groups/change', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async queryRegistrationGroups(eventId: string, body: Schemas['RegistrationGroupQueryRequest'], signal?: AbortSignal): Promise<Schemas['RegistrationGroupSnapshot']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/groups/query', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async createRegistrationGroups(eventId: string, body: Schemas['RegistrationGroupCreateRequest'], signal?: AbortSignal): Promise<Schemas['RegistrationGroupCreated']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/groups/create', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async listRegistrationGroups(eventId: string, body: Schemas['RegistrationGroupListRequest'], signal?: AbortSignal): Promise<Schemas['RegistrationGroupList']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/groups/list', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async queryRegistrationFees(eventId: string, body: Schemas['RegistrationFeeQuery'], signal?: AbortSignal): Promise<Schemas['RegistrationFeePage']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/fees/query', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async assessRegistrationFees(eventId: string, body: Schemas['RegistrationFeeAssess'], signal?: AbortSignal): Promise<Schemas['RegistrationFeeReceipt']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/fees/assess', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async collectRegistrationFees(eventId: string, body: Schemas['RegistrationFeeCollect'], signal?: AbortSignal): Promise<Schemas['RegistrationFeeReceipt']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/fees/collect', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async reverseRegistrationFees(eventId: string, body: Schemas['RegistrationFeeReverse'], signal?: AbortSignal): Promise<Schemas['RegistrationFeeReceipt']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/fees/reverse', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async issueMyRegistrationPass(eventId: string, body: Schemas['RegistrationPassRequest'], signal?: AbortSignal): Promise<Schemas['RegistrationPass']> {
      return unwrap(raw.POST('/api/operations/me/registrations/events/{eventId}/pass', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async recordRegistrationCheckIn(eventId: string, body: RegistrationCheckInInput, signal?: AbortSignal): Promise<Schemas['RegistrationCheckInReceipt']> {
      if ((body.code === undefined) === (body.personId === undefined)) {
        throw new OperationsApiError(400, 'invalid_registration');
      }
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/check-ins', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async submitMyRegistration(eventId: string, body: Schemas['RegistrationSubmission'], signal?: AbortSignal): Promise<Schemas['RegistrationResult']> {
      return unwrap(raw.POST('/api/operations/me/registrations/events/{eventId}/entries', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async requestMyRegistrationCancellation(eventId: string, entryId: string, body: Schemas['RegistrationChange'], signal?: AbortSignal): Promise<Schemas['RegistrationResult']> {
      return unwrap(raw.POST('/api/operations/me/registrations/events/{eventId}/entries/{entryId}/request-cancel', {
        ...registrationParams({eventId, entryId}, signal), body
      }));
    },
    async queryMyRegistrations(body: Schemas['RegistrationEventQuery'], signal?: AbortSignal): Promise<Schemas['MyRegistrationPage']> {
      return unwrap(raw.POST('/api/operations/me/registrations/query', {
        signal, redirect: 'error', cache: 'no-store', body
      }));
    },
    async queryRegistrationEvents(body: Schemas['RegistrationEventQuery'], signal?: AbortSignal): Promise<Schemas['RegistrationEventPage']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/query', {
        signal, redirect: 'error', cache: 'no-store', body
      }));
    },
    async queryRegistrationRoster(eventId: string, body: Schemas['RegistrationRosterQuery'], signal?: AbortSignal): Promise<Schemas['RegistrationRosterPage']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/roster', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async previewRegistrationNotice(eventId: string, body: Schemas['RegistrationNoticeRequest'], signal?: AbortSignal): Promise<Schemas['RegistrationNoticeReceipt']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/notice-previews', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async reviewRegistrationNoticeRecipients(eventId: string, previewId: string, body: Schemas['RegistrationNoticeRequest'], signal?: AbortSignal): Promise<Schemas['RegistrationNoticeReview']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/notice-previews/{previewId}/recipients', {
        ...registrationParams({eventId, previewId}, signal), body
      }));
    },
    // Confirm only after a human review, with a distinct operationId. Retain it for retries.
    async confirmRegistrationNotice(eventId: string, previewId: string, body: Schemas['RegistrationNoticeRequest'], signal?: AbortSignal): Promise<Schemas['RegistrationNoticeReceipt']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/notice-previews/{previewId}/confirm', {
        ...registrationParams({eventId, previewId}, signal), body
      }));
    },
    async changeRegistrationEvent(eventId: string, body: Schemas['RegistrationLifecycle'], signal?: AbortSignal): Promise<Schemas['RegistrationEventReceipt']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/lifecycle', {
        ...registrationParams({eventId}, signal), body
      }));
    },
    async approveRegistration(eventId: string, entryId: string, body: Schemas['RegistrationApproval'], signal?: AbortSignal): Promise<Schemas['RegistrationResult']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/entries/{entryId}/approve', {
        ...registrationParams({eventId, entryId}, signal), body
      }));
    },
    async rejectRegistration(eventId: string, entryId: string, body: Schemas['RegistrationRejection'], signal?: AbortSignal): Promise<Schemas['RegistrationResult']> {
      return unwrap(raw.POST('/api/admin/operations/registrations/events/{eventId}/entries/{entryId}/reject', {
        ...registrationParams({eventId, entryId}, signal), body
      }));
    },
    getMyAccess(signal?: AbortSignal): Promise<OperationsAccessSnapshot> {
      // Gateway derives X-HHC-Scopes from the verified token; browsers must not synthesize it.
      return unwrap(raw.GET('/api/operations/me/access', {signal, cache: 'no-store'}));
    },
    searchPublicBookingResources(query: ResourceSearchQuery, signal?: AbortSignal): Promise<ResourceSearchPage> {
      return unwrap(raw.GET('/api/operations/booking/resource-search', searchOptions(query, signal)));
    },
    searchMyReservableResources(query: ResourceSearchQuery, signal?: AbortSignal): Promise<ResourceSearchPage> {
      return unwrap(raw.GET('/api/operations/me/resource-search', searchOptions(query, signal)));
    },
    listBookingQueue(query: BookingQueueQuery = {}, signal?: AbortSignal): Promise<BookingQueue> {
      return unwrap(raw.GET('/api/admin/operations/booking-queue', {params: {query}, signal, cache: 'no-store'}));
    },
    listResourceReservations(query: ResourceReservationQuery = {}, signal?: AbortSignal): Promise<ResourceReservation[]> {
      return unwrap(raw.GET('/api/admin/operations/resource-reservations', {params: {query}, signal, cache: 'no-store'}));
    },
    confirmAdminVehicleHandoff(write: BookingWrite, body: ConfirmHandoffInput, signal?: AbortSignal): Promise<ResourceReservation> {
      return unwrap(raw.POST('/api/admin/operations/resource-reservations/{reservationId}/confirm-handoff', {
        params: {path: {reservationId: write.reservationId}, header: bookingHeaders(write)},
        body, signal, cache: 'no-store'
      }));
    },
    notifyAffectedReservation(write: BookingWrite, body: NotifyAffectedInput, signal?: AbortSignal): Promise<NotifyAffectedResult> {
      return unwrap(raw.POST('/api/admin/operations/resource-reservations/{reservationId}/notify-affected', {
        params: {path: {reservationId: write.reservationId}, header: bookingHeaders(write)},
        body, signal, cache: 'no-store'
      }));
    },
    rescheduleMyResourceReservation(write: BookingWrite, body: BookingRescheduleInput, signal?: AbortSignal): Promise<ResourceReservation> {
      return unwrap(raw.POST('/api/operations/me/resource-reservations/{reservationId}/reschedule', {
        params: {path: {reservationId: write.reservationId}, header: bookingHeaders(write)},
        body, signal, cache: 'no-store'
      }));
    },
    rescheduleVisitorBooking(write: BookingWrite, body: BookingRescheduleInput, proof: string, signal?: AbortSignal): Promise<ResourceReservation> {
      return unwrap(raw.POST('/api/operations/booking/reservations/{id}/reschedule', {
        params: {path: {id: write.reservationId}, header: bookingHeaders(write)},
        headers: {'X-HHC-Booking-Proof': proof},
        body, signal, cache: 'no-store', redirect: 'error'
      }));
    }
  };
}

function withToken(request: Request, token: string | null): Request {
  const headers = new Headers(request.headers);
  headers.set('accept', 'application/json');
  if (token) headers.set('authorization', `Bearer ${token}`);
  else headers.delete('authorization');
  return new Request(request, {headers, referrerPolicy: request.referrerPolicy});
}

async function apiError(response: Response, body: unknown): Promise<OperationsApiError> {
  let value = body;
  if (value === undefined) {
    try { value = await response.clone().json(); } catch { value = undefined; }
  }
  const record = typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
  return new OperationsApiError(
    response.status,
    typeof record.error_code === 'string' ? record.error_code : typeof record.error === 'string' ? record.error : undefined,
    typeof record.message === 'string' ? record.message : undefined,
    response.status === 429 ? response.headers.get('Retry-After') ?? undefined : undefined
  );
}

function absoluteBaseUrl(value: string): string {
  const origin = globalThis.location?.origin ?? 'http://localhost';
  const url = new URL(value || '/', origin);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || /[?#]/.test(url.href)) {
    throw new OperationsApiError(400, 'invalid_base_url');
  }
  return url.href.replace(/\/+$/, '');
}
