import type {Client} from 'openapi-fetch';
import type {components, paths} from './generated.js';

export type RegistrationWindow = components['schemas']['RegistrationWindow'];
export type RegistrationWindowSummary = components['schemas']['RegistrationWindowSummary'];
export type RegistrationWindowPreview = components['schemas']['RegistrationWindowPreview'];
export type RegistrationWindowQuery = components['schemas']['RegistrationWindowQuery'];
export type RegistrationWindowList = components['schemas']['RegistrationWindowList'];
export type RegistrationWindowReceipt = components['schemas']['RegistrationWindowReceipt'];
export type RegistrationWindowAnswer = components['schemas']['RegistrationWindowAnswer'];
export type RegistrationWindowDeskRow = components['schemas']['RegistrationWindowDeskRow'];
export type RegistrationWindowDeskQuery = components['schemas']['RegistrationWindowDeskQuery'];
export type RegistrationWindowDesk = components['schemas']['RegistrationWindowDesk'];
export type RegistrationWindowDecision = components['schemas']['RegistrationWindowDecision'];
export type RegistrationWindowReset = components['schemas']['RegistrationWindowReset'];
export type RegistrationWindowResetResult = components['schemas']['RegistrationWindowResetResult'];
export type RegistrationWindowMemberQuery = components['schemas']['RegistrationWindowMemberQuery'];
export type RegistrationWindowLayout = components['schemas']['RegistrationWindowLayout'];
export type RegistrationWindowMember = components['schemas']['RegistrationWindowMember'];
export type RegistrationWindowMemberList = components['schemas']['RegistrationWindowMemberList'];
export type RegistrationWindowSubmission = components['schemas']['RegistrationWindowSubmission'];
export type RegistrationWindowReview = components['schemas']['RegistrationWindowReview'];
export type RegistrationWindowMode = RegistrationWindowReceipt['mode'];

const options = {cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer'} as const;

export function registrationWindows(
  raw: Client<paths>,
  unwrap: <T>(request: Promise<{data?: T; error?: unknown; response: Response}>) => Promise<T>,
  workbook: (result: {data?: Blob; error?: unknown; response: Response}) => Promise<Blob>
) {
  return {
    admin: {
      pause(body: components['schemas']['RegistrationWindowControl'], signal?: AbortSignal): Promise<components['schemas']['RegistrationWindowControlResult']> {
        return unwrap(raw.POST('/api/admin/operations/registrations/windows/pause', {...options, signal, body}));
      },
      officeCheck(body: components['schemas']['RegistrationWindowOfficeCheck'], signal?: AbortSignal): Promise<components['schemas']['RegistrationWindowOfficeResult']> {
        return unwrap(raw.POST('/api/admin/operations/registrations/windows/office-check', {...options, signal, body}));
      },
      officeView(body: components['schemas']['RegistrationWindowOfficeView'], signal?: AbortSignal): Promise<components['schemas']['RegistrationWindowOfficeTable']> {
        return unwrap(raw.POST('/api/admin/operations/registrations/windows/office-view', {...options, signal, body}));
      },
      async officeDownload(body: components['schemas']['RegistrationWindowOfficeDownload'], signal?: AbortSignal): Promise<Blob> {
        return workbook(await raw.POST('/api/admin/operations/registrations/windows/office-download', {...options, signal, body, parseAs: 'blob'}));
      },
      query(body: RegistrationWindowQuery, signal?: AbortSignal): Promise<RegistrationWindowList> {
        return unwrap(raw.POST('/api/admin/operations/registrations/windows/query', {...options, signal, body}));
      },
      preview(body: RegistrationWindow, signal?: AbortSignal): Promise<RegistrationWindowPreview> {
        return unwrap(raw.POST('/api/admin/operations/registrations/windows/preview', {...options, signal, body}));
      },
      save(body: RegistrationWindow, signal?: AbortSignal): Promise<RegistrationWindowSummary> {
        return unwrap(raw.POST('/api/admin/operations/registrations/windows/save', {...options, signal, body}));
      },
      desk(body: RegistrationWindowDeskQuery, signal?: AbortSignal): Promise<RegistrationWindowDesk> {
        return unwrap(raw.POST('/api/admin/operations/registrations/windows/desk', {...options, signal, body}));
      },
      decide(body: RegistrationWindowDecision, signal?: AbortSignal): Promise<RegistrationWindowReceipt> {
        return unwrap(raw.POST('/api/admin/operations/registrations/windows/decide', {...options, signal, body}));
      },
      reset(body: RegistrationWindowReset, signal?: AbortSignal): Promise<RegistrationWindowResetResult> {
        return unwrap(raw.POST('/api/admin/operations/registrations/windows/reset', {...options, signal, body}));
      },
    },
    me: {
      query(body: RegistrationWindowMemberQuery, signal?: AbortSignal): Promise<RegistrationWindowMemberList> {
        return unwrap(raw.POST('/api/operations/me/registrations/windows/query', {...options, signal, body}));
      },
      review(body: RegistrationWindowSubmission, signal?: AbortSignal): Promise<RegistrationWindowReview> {
        return unwrap(raw.POST('/api/operations/me/registrations/windows/review', {...options, signal, body}));
      },
      submit(body: RegistrationWindowSubmission, signal?: AbortSignal): Promise<RegistrationWindowReceipt> {
        return unwrap(raw.POST('/api/operations/me/registrations/windows/submit', {...options, signal, body}));
      },
      desk(body: RegistrationWindowDeskQuery, signal?: AbortSignal): Promise<RegistrationWindowDesk> {
        return unwrap(raw.POST('/api/operations/me/registrations/windows/desk', {...options, signal, body}));
      },
      decide(body: RegistrationWindowDecision, signal?: AbortSignal): Promise<RegistrationWindowReceipt> {
        return unwrap(raw.POST('/api/operations/me/registrations/windows/decide', {...options, signal, body}));
      },
      reset(body: RegistrationWindowReset, signal?: AbortSignal): Promise<RegistrationWindowResetResult> {
        return unwrap(raw.POST('/api/operations/me/registrations/windows/reset', {...options, signal, body}));
      },
    },
  };
}
