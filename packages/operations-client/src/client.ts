import createClient from 'openapi-fetch';
import type {components, operations, paths} from './generated.js';
import type {OperationsAccessSnapshot} from './access.js';

type Schemas = components['schemas'];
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

  constructor(status: number, code?: string, message = 'Operations request failed') {
    super(message);
    this.name = 'OperationsApiError';
    this.status = status;
    this.code = code;
  }
}

export function createOperationsClient(options: {
  baseUrl: string;
  getAccessToken: () => Promise<string | null>;
  refreshAfterUnauthorized: (rejectedToken: string) => Promise<string | null>;
  fetcher?: typeof fetch;
}) {
  const fetcher = options.fetcher ?? fetch;
  const baseUrl = absoluteBaseUrl(options.baseUrl);
  const visitorBookingPrefix = baseUrl + '/api/operations/booking/';
  const authenticatedFetch: typeof fetch = async (input, init) => {
    const incoming = new Request(input, init);
    if (incoming.url.startsWith(visitorBookingPrefix)) {
      return fetcher(new Request(withToken(incoming, null), {credentials: 'omit'}));
    }
    const token = await options.getAccessToken();
    const request = withToken(incoming, token);
    const response = await fetcher(request.clone());
    if (response.status !== 401 || !token) return response;

    const refreshed = await options.refreshAfterUnauthorized(token);
    if (!refreshed) return response;
    return fetcher(withToken(request, refreshed));
  };
  const raw = createClient<paths>({
    baseUrl,
    fetch: authenticatedFetch
  });

  async function unwrap<T>(request: Promise<{data?: T; error?: unknown; response: Response}>): Promise<T> {
    const result = await request;
    if (result.error !== undefined || !result.response.ok) throw await apiError(result.response, result.error);
    if (result.data === undefined) throw new OperationsApiError(result.response.status, 'invalid_response');
    return result.data;
  }

  return {
    raw,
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
  return new Request(request, {headers});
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
    typeof record.message === 'string' ? record.message : undefined
  );
}

function absoluteBaseUrl(value: string): string {
  const base = value.replace(/\/$/, '');
  if (/^https?:\/\//.test(base)) return base;
  const origin = globalThis.location?.origin ?? 'http://localhost';
  return new URL(base || '/', origin).toString().replace(/\/$/, '');
}
