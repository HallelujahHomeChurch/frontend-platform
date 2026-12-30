import type {Client} from 'openapi-fetch';
import type {components, paths} from './generated.js';

export type RegistrationWindow = components['schemas']['RegistrationWindow'];
export type OfficeAuthority = {authorityId?:string; assignmentId?:string};
export type RegistrationWindowSummary = components['schemas']['RegistrationWindowSummary'] & OfficeAuthority & {
  stayChangeUntil?:string; canPreviewAlignment?:boolean;canSetStayDeadline?:boolean;canSetDeadlines?:boolean;canSetBasicDeadlines?:boolean; roomsEnabled?:boolean;
  supplementUntil?:string; globalAdmin?:boolean; eventAdmin?:boolean; intakePaused?:boolean; stayLocked?:boolean; officeTables?:boolean
};
type WindowScope = {eventId:string;eventVersion:string} & OfficeAuthority;
export type RegistrationManagers = {revision:string; managerIds:string[]};
export type AgentState = {agentId?:string;agentVersion?:string;contactPending?:boolean;returned?:boolean;returnId?:string;supplementUntil?:string};
export type AgentCommand = WindowScope & {entryId:string;subjectId:string;revision:string} & (
  {action:'transfer';accountId:string;consent:true} | {action:'return'|'revoke'} | {action:'reopen';reason:string;supplementUntil:string});
export type BookingCommand = {code:string;batchId:string} & ({action:'assign';recipient:string}|{action:'issued'|'close'});
type Endpoint<B,R> = {post:{requestBody:{content:{'application/json':B}};responses:{200:{content:{'application/json':R}}}}};
type ManagerCommand = WindowScope & ({action:'list'} | {action:'add'|'remove';revision:string;accountId:string});
export type AnnualDeadlines = {closesAt:string; supplementUntil:string; stayChangeUntil:string};
export type AnnualDeadlineCommand = AnnualDeadlines & {
  action:'previewDeadlines'|'setDeadlines'; eventId:string; eventVersion:string;
  authorityId:string; assignmentId?:string; controlVersion:string;
};
export type AnnualDeadlineReview = AnnualDeadlines &
  Pick<AnnualDeadlineCommand,'eventId'|'eventVersion'|'controlVersion'> & {
    endsAt:string; stayLocked:boolean; applied:boolean;
    previous:Partial<AnnualDeadlines>; changed:(keyof AnnualDeadlines)[];
  };
type DeadlineCommand = WindowScope & {action:"deadline";controlVersion:string;supplementUntil:string};
export type AnnualTracking = WindowScope & {action:'track';bookingId:string;trackingVersion:string;revision:string} &
  ({outcome:'office'|'member';followAt:string}|{outcome:'resolved'});
type StayDeadline = WindowScope & {action:'stayDeadline';controlVersion:string;stayChangeUntil:string};
export type AnnualRoom = {name:string;capacity:number;accessible:boolean;lowFloor:boolean;nearElevator:boolean};
export type AnnualRoomPlan = {
  night:string;revision:string;locked:boolean;rooms:AnnualRoom[];
  people:{code:string;groupId:string;room?:string;draftRoom?:string;vacancy:boolean;eligible:boolean;
    careReview?:boolean;source?:'member'|'overseas'|'vacancy';blocksLock?:boolean;
    actor?:'self'|'host'|'office'|'system';
    reason?:'vacancy'|'care'|'change'|'cancellation'|'group'|'locked'|'ineligible'|'capacity'|'unconfigured'}[];
};
export type AnnualRoomCommand = WindowScope & {night:string} & (
  {action:'rooms'} | ({action:'roomAdd';revision:string} & AnnualRoom) |
  {action:'roomDraft'|'roomPublish';revision:string;name:string;codes:string[];requiresAccessible:boolean}
);
export type AnnualAlignmentPreview = {view:'alignment';eventId:string;eventVersion:string;until:string;
  totals: Record<'orders'|'people'|'assigned'|'confirmed'|'independent'|'missing'|'eligible'|'exceptions',number>};
type OfficeItinerary = {
  action: 'people'|'tickets'|'completeMissingLeg'|'start'|'draft'|'finish'|'abandon'|'exportSelected'|'batch'|'list'|'detail'|'save'|'void'|'export';
  operationId: string;
};
type EmergencyTarget = {entryId:string; subjectId:string; revision:string};
type EmergencyRequest = WindowScope & {proofId:string; view:'roster'; emergency:EmergencyTarget};
export type EmergencyDetail = Pick<WindowScope,'eventId'|'eventVersion'> & EmergencyTarget & {
  until:string; contact:{name:string; phone:string}|null;
};
// A separate read on the existing route, like emergencyDetail. It provides no
// passenger rows or authority to submit a change.
export type FlightSettingsView = {
  kind:'flightSettings'; eventId:string; eventVersion:string; until:string; flightChangesEnabled:boolean;
  flightSegments:Array<{id:string;default:boolean;direction:'out'|'back';airline:string;flight:string;route:string;date:string;time:string;zone:string}>;
  flightGroups:Array<{
    id:string; version:string; name:string; default:boolean;
    flight:{outDate:string;outTime:string;outRoute:string;outFlight:string;outZone?:string;
      backDate:string;backTime:string;backRoute:string;backFlight:string;backZone?:string};
  }>;
};
type FlightSettingsRequest = WindowScope & {authorityId:string;proofId:string};
type FlightSettingsEndpoint = {'/api/admin/operations/registrations/windows/office-view':
  Endpoint<FlightSettingsRequest & {view:'tickets';ticketDesk:{action:'flightSettings';flightAware:true}},FlightSettingsView>};
type EmergencyEndpoint = {'/api/admin/operations/registrations/windows/office-view': Endpoint<EmergencyRequest,EmergencyDetail>};
type PreviewEndpoint = {'/api/admin/operations/registrations/windows/office-view': Endpoint<WindowScope & {proofId:string;view:'alignment'},AnnualAlignmentPreview>};
export type AnnualLateRegistration = components['schemas']['AnnualLateRegistration'];
export type LateRegistrationCommand = WindowScope & {authorityId:string} & (
  {action:'lateList';filter:'active'|'used'|'inactive';page:number} |
  {action:'lateSearch';email:string} |
  {action:'lateOpen';email:string;accountId:string;until:string;revision?:string} |
  {action:'lateExtend';accountId:string;revision:string;until:string} |
  {action:'lateRevoke';accountId:string;revision:string});
type LateResult = {lateRows:AnnualLateRegistration[];more?:boolean};
type SearchAgents = WindowScope & {action:'search';keyword:string};
type AgentList = {rows:{accountId:string;name:string}[]};
type WindowPaths = paths & {
  '/api/admin/operations/registrations/windows/managers': Endpoint<ManagerCommand,RegistrationManagers>;
  '/api/admin/operations/registrations/windows/agent': Endpoint<LateRegistrationCommand|AgentCommand|SearchAgents|DeadlineCommand|AnnualDeadlineCommand|StayDeadline|AnnualRoomCommand|AnnualTracking,LateResult|(AgentState & {revision:string})|AgentList|AnnualRoomPlan|AnnualDeadlineReview|{stayChangeUntil:string}>;
};
export type RegistrationWindowPreview = components['schemas']['RegistrationWindowPreview'];
export type RegistrationStayChoice = 'office' | 'family' | 'friends';
type WaitReason = NonNullable<RegistrationWindowReceipt['waitReason']>;
export type RegistrationStay = {leaveFamily?:true; previewRevision?:string; choice: RegistrationStayChoice; code?: string; create?: true; familySubjects?:string[]};
export type RegistrationStayQuery = {eventId: string} & (
  {stay: {action:'family'}} |
  {stay: {action:'preview'; code:string}} |
  {entryId:string; stay: {action:'status'} | {action:'invite' | 'revoke'; revision:string} |
    ({action:'change'; revision:string} & RegistrationStay)}
);
export type RegistrationPersonStayQuery = {
  eventId:string; entryId:string;
  person:{subjectId:string;revision:string;action:'stayStatus'|'stayInvite'|'stayRevoke'};
};
export type RegistrationPersonStayStatus = {
  revision:string; groupId?:string; people:number; canInvite:boolean; canRevoke:boolean;
  code?:string; inviteUnavailable?:boolean;
};
export type RegistrationStayResult = {
  canLeaveFamily?:boolean; familyRoomPeers?:{name:string;relationship?:string}[];
  invitationInvalid?:boolean; inviteUnavailable?:boolean;
  stayChangeUntil?:string;
  revision:string; choice:RegistrationStayChoice; groupId?:string; people:number; code?:string;
  locked:boolean; familySubjects?:string[];familyLocked?:boolean;familyHostName?:string;awaitingHost?:boolean; pending?:{waitReason?:WaitReason;create?:boolean;invitationInvalid?:boolean;awaitingHost?:boolean;choice:RegistrationStayChoice;groupId?:string;familySubjects?:string[]}
};
export type RegistrationStayDesk = {rows: (Omit<RegistrationStayResult,'locked'|'code'> &
  {entryId:string;entryVersion:string;name:string;state:string;groups?:{groupId:string;people:number}[];vacancies?:number;unplaced?:number})[]; total:number;locked:boolean};
export type RegistrationWindowQuery = components['schemas']['RegistrationWindowQuery'];
export type RegistrationWindowList = Omit<components['schemas']['RegistrationWindowList'],'rows'> & {rows:RegistrationWindowSummary[];cleanup?:{eventId:string;purgeAt:string;pendingBookings?:number;status:"scheduled"|"running"|"complete"|"failed"}[];globalAdmin?:boolean};
export type RegistrationWindowReceipt = components['schemas']['RegistrationWindowReceipt'];
export type RegistrationWindowAnswer = components['schemas']['RegistrationWindowAnswer'];
type PersonStay = {
  waitReason?:WaitReason;
  effective?:boolean;people?:number;canInvite?:boolean;create?:boolean;invitationInvalid?:boolean;awaitingHost?:boolean;
  choice:RegistrationStayChoice;groupId?:string;affectedPositions?:number[]};
export type FamilyStaySuggestion = {
  canLeaveFamily?:boolean;
  suggestFamily:boolean;
  familyLocked:boolean;
  familyHostName?:string;
  members:{subjectId:string;name:string;available:boolean;selected:boolean}[];
};
export type RegistrationGuestType = components['schemas']['WindowGuestType'];
export type RegistrationGuestPolicy = components['schemas']['WindowGuestPolicy'];
export type RegistrationGuestPolicyCommand = components['schemas']['WindowGuestPolicyCommand'];
export type RegistrationGuestPolicyResult = components['schemas']['WindowGuestPolicyResult'];
export type RegistrationPerson = AgentState & {guestType?:RegistrationGuestType;splitAuthority?:boolean;familyLocked?:boolean;familyHostName?:string;requiresCare?:boolean;entryState?:RegistrationWindowReceipt['state'];stay?:PersonStay;pendingStay?:PersonStay;ticketChange?:'pending'|'independent';bookingState?:'assigned'|'issued';subjectId:string;position?:number;revision?:string;state?:'active'|'cancel_pending'|'canceled'|'append_pending'|'reapply_pending'|'rejected'};
export type RegistrationWindowDeskRow = components['schemas']['RegistrationWindowDeskRow'] & {participants?:RegistrationPerson[]};
export type RegistrationWindowDeskQuery = components['schemas']['RegistrationWindowDeskQuery'] & OfficeAuthority & {entryId?:string};
export type RegistrationWindowDesk = Omit<components['schemas']['RegistrationWindowDesk'],'rows'> & {rows:RegistrationWindowDeskRow[]};
export type RegistrationWindowDecision = components['schemas']['RegistrationWindowDecision'] & OfficeAuthority & {stayRevision?:string;subjectId?:string;personRevision?:string};
export type RegistrationWindowReset = components['schemas']['RegistrationWindowReset'] & OfficeAuthority;
export type RegistrationWindowResetResult = components['schemas']['RegistrationWindowResetResult'];
export type RegistrationWindowMemberQuery = components['schemas']['RegistrationWindowMemberQuery'];
export type RegistrationWindowLayout = components['schemas']['RegistrationWindowLayout'];
export type RegistrationWindowMember = components['schemas']['RegistrationWindowMember'] & {
  basicUntil?:string; activityUntil?:string; annualHousehold?:boolean;
  delegations?: (RegistrationPerson & {stayChangeUntil?:string;entryId:string;firstTime:boolean;choice:'independent'|'pending'|'office'})[];
  stayChangeUntil?:string;
  stayEnabled?: boolean;
  stayLocked?:boolean;
  participants?: (RegistrationPerson & {firstTime:boolean; choice:'independent'|'pending'|'office'})[]
};
export type RegistrationWindowMemberList = Omit<components['schemas']['RegistrationWindowMemberList'],'rows'> & {rows:RegistrationWindowMember[]};
export type RegistrationWindowSubmission = components['schemas']['RegistrationWindowSubmission'] & {entryId?:string;stay?:RegistrationStay};
export type RegistrationWindowReview = components['schemas']['RegistrationWindowReview'];
export type RegistrationWindowMode = RegistrationWindowReceipt['mode'];

const options = {cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer'} as const;

export function registrationWindows(
  raw: Client<paths>,
  unwrap: <T>(request: Promise<{data?: T; error?: unknown; response: Response}>) => Promise<T>,
  workbook: (result: {data?: Blob; error?: unknown; response: Response}) => Promise<Blob>
) {
  const extended = raw as Client<WindowPaths>;
  return {
    admin: {
      manageRegistrationWindowFormStudio(body: components['schemas']['RegistrationWindowFormStudioRequest'], signal?: AbortSignal): Promise<components['schemas']['RegistrationWindowFormStudio']> {
        return unwrap(raw.POST('/api/admin/operations/registrations/windows/form-studio', {...options, signal, body}));
      },
      guestPolicy(body: RegistrationGuestPolicyCommand, signal?: AbortSignal): Promise<RegistrationGuestPolicyResult> {
        return unwrap(raw.POST('/api/admin/operations/registrations/windows/guest-policy', {...options, signal, body}));
      },
      managers(body:ManagerCommand,signal?:AbortSignal):Promise<RegistrationManagers> {
        return unwrap(extended.POST('/api/admin/operations/registrations/windows/managers',{...options,signal,body}));
      },
      async deadlines(body:AnnualDeadlineCommand,signal?:AbortSignal):Promise<AnnualDeadlineReview> {
        return await unwrap(extended.POST('/api/admin/operations/registrations/windows/agent',{...options,signal,body})) as AnnualDeadlineReview;
      },
      async stayDeadline(body:StayDeadline,signal?:AbortSignal):Promise<{stayChangeUntil:string}> {
        return await unwrap(extended.POST('/api/admin/operations/registrations/windows/agent',{...options,signal,body})) as {stayChangeUntil:string};
      },
      async track(body:AnnualTracking,signal?:AbortSignal):Promise<{revision:string}> {
        return await unwrap(extended.POST('/api/admin/operations/registrations/windows/agent',{...options,signal,body})) as {revision:string};
      },
      async rooms(body:AnnualRoomCommand,signal?:AbortSignal):Promise<AnnualRoomPlan> {
        return await unwrap(extended.POST('/api/admin/operations/registrations/windows/agent',{...options,signal,body})) as AnnualRoomPlan;
      },
      async deadline(body:DeadlineCommand,signal?:AbortSignal):Promise<{supplementUntil:string}> {
        return await unwrap(extended.POST('/api/admin/operations/registrations/windows/agent',{...options,signal,body})) as {supplementUntil:string};
      },
      async lateRegistration(body:LateRegistrationCommand,signal?:AbortSignal):Promise<LateResult> {
        const result = await unwrap(extended.POST('/api/admin/operations/registrations/windows/agent',{...options,signal,body}));
        if (!result || !('lateRows' in result) || !Array.isArray(result.lateRows)) throw new Error('Invalid late registration response');
        return result;
      },
      async searchAgents(body:SearchAgents,signal?:AbortSignal):Promise<AgentList> {
        return await unwrap(extended.POST('/api/admin/operations/registrations/windows/agent',{...options,signal,body})) as AgentList;
      },
      async agent(body:AgentCommand,signal?:AbortSignal):Promise<AgentState & {revision:string}> {
        return await unwrap(extended.POST('/api/admin/operations/registrations/windows/agent',{...options,signal,body})) as AgentState & {revision:string};
      },
      async stayDesk(body: RegistrationWindowDeskQuery & {stay:true},signal?:AbortSignal) {
        const result: unknown = await unwrap(raw.POST('/api/admin/operations/registrations/windows/desk', {...options,signal,body}));
        return result as RegistrationStayDesk;
      },
      pause(body: components['schemas']['RegistrationWindowControl'] & OfficeAuthority & {scope?:'intake'|'stay'}, signal?: AbortSignal): Promise<components['schemas']['RegistrationWindowControlResult']> {
        return unwrap(raw.POST('/api/admin/operations/registrations/windows/pause', {...options, signal, body}));
      },
      officeCheck(body: components['schemas']['RegistrationWindowOfficeCheck'] & OfficeAuthority, signal?: AbortSignal): Promise<components['schemas']['RegistrationWindowOfficeResult']> {
        return unwrap(raw.POST('/api/admin/operations/registrations/windows/office-check', {...options, signal, body}));
      },
      alignmentPreview(body:WindowScope & {proofId:string}, signal?:AbortSignal):Promise<AnnualAlignmentPreview> {
        return unwrap((raw as unknown as Client<PreviewEndpoint>).POST('/api/admin/operations/registrations/windows/office-view',
          {...options, signal, body: {...body,view:'alignment'}}));
      },
      flightSettings({eventId,eventVersion,authorityId,assignmentId,proofId}:FlightSettingsRequest,signal?:AbortSignal):Promise<FlightSettingsView> {
        return unwrap((raw as unknown as Client<FlightSettingsEndpoint>).POST('/api/admin/operations/registrations/windows/office-view',
          {...options,signal,body:{eventId,eventVersion,authorityId,assignmentId,proofId,view:'tickets',ticketDesk:{action:'flightSettings',flightAware:true}}}));
      },
      emergencyDetail(body:EmergencyRequest, signal?:AbortSignal):Promise<EmergencyDetail> {
        return unwrap((raw as unknown as Client<EmergencyEndpoint>).POST('/api/admin/operations/registrations/windows/office-view',
          {...options,signal,body}));
      },
      officeView(body: components['schemas']['RegistrationWindowOfficeView'] & OfficeAuthority & {booking?:BookingCommand;itinerary?:OfficeItinerary}, signal?: AbortSignal): Promise<components['schemas']['RegistrationWindowOfficeTable'] & {participantRefs?:Record<string,{entryId:string;subjectId:string;emergencyRevision?:string;ticketProgress?:'pending'|'booking'|'purchased';waitReason?:'verifying'|'office'}>;stayCases?:Record<string,number>;tracking?:Record<string,{bookingId:string;trackingVersion:string;revision:string;recipient:string;outcome?:'office'|'member'|'resolved';followAt?:string}>;batchId?:string;needs?:Record<string,string>;deliveryChanged?:string[];stays?:Record<string,{entryId:string;choice:RegistrationStayChoice;groupId?:string;room?:string;pending?:PersonStay}>}> {
        return unwrap(raw.POST('/api/admin/operations/registrations/windows/office-view', {...options, signal, body}));
      },
      async officeDownload(body: components['schemas']['RegistrationWindowOfficeDownload'] & OfficeAuthority, signal?: AbortSignal): Promise<Blob> {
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
      submitRegistrationWindowFormStudio(body: components['schemas']['RegistrationWindowFormStudioMemberRequest'], signal?: AbortSignal): Promise<components['schemas']['RegistrationWindowFormStudioMember']> {
        return unwrap(raw.POST('/api/operations/me/registrations/windows/form-studio', {...options, signal, body}));
      },
      async personStay(body:RegistrationPersonStayQuery, signal?:AbortSignal):Promise<RegistrationPersonStayStatus> {
        return await unwrap(raw.POST('/api/operations/me/registrations/windows/query',
          {...options,signal,body:body as unknown as RegistrationWindowMemberQuery})) as unknown as RegistrationPersonStayStatus;
      },
      async person(body:{eventId:string;entryId:string;person:{subjectId:string;revision:string;agentVersion?:string} & ({action:'stay';previewRevision?:string;choice:RegistrationStayChoice;code?:string;create?:true}|{action:'cancel'|'reapply'|'independent'}|{action:'correct';firstTime:boolean})},signal?:AbortSignal) {
        return await unwrap(raw.POST('/api/operations/me/registrations/windows/query',
          {...options,signal,body:body as unknown as RegistrationWindowMemberQuery})) as unknown as RegistrationWindowReceipt;
      },
      async stay<T extends RegistrationStayQuery>(body:T, signal?:AbortSignal) {
        // The query route dispatches on the stay action. Keep the response union local.
        const result:unknown = await unwrap(raw.POST('/api/operations/me/registrations/windows/query',
          {...options, signal, body:body as unknown as RegistrationWindowMemberQuery}));
        return result as T extends {stay:{action:'family'}} ? FamilyStaySuggestion : T extends {stay:{action:'preview'}} ? {groupId:string;people:number;previewRevision?:string} : RegistrationStayResult;
      },
      async query(body: RegistrationWindowMemberQuery, signal?: AbortSignal): Promise<RegistrationWindowMemberList> {
        return await unwrap(raw.POST('/api/operations/me/registrations/windows/query', {...options, signal, body}));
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
