import type { ServiceConsentMode, ServiceEgress } from '@theweave/api';

/** Who is calling a service. The renderer derives it from the iframe origin. */
export type ServiceCaller =
  | {
      kind: 'applet';
      appletId: string;
      name: string;
      /** The tool's groups (DNA hashes), given only for services that are bound to a group. */
      groupIds?: string[];
    }
  | { kind: 'cross-group'; toolId: string; name: string }
  | { kind: 'moss' };

export type ServiceCallerKind = ServiceCaller['kind'];

/** Where a call came from. Sessions are owned by the frame and close with it. */
export interface CallOrigin {
  caller: ServiceCaller;
  /** The window (webContents id) that sent the call and receives its events. */
  senderId: number;
  /** The renderer's key for the frame inside that window. */
  frameKey: string;
}

/** A network handle limited to the destinations that the current grant names. */
export interface Egress {
  fetch(url: string, init?: RequestInit): Promise<Response>;
}

export interface OpSpec {
  consent: ServiceConsentMode;
  /**
   * For `grant` operations: refuse without an existing grant instead of
   * asking. Used where asking would surprise the person (a background warm-up).
   */
  requireExistingGrant?: boolean;
  /** `opens` replies `{ sessionId }`; `uses` and `closes` take `args.sessionId`. */
  session?: 'opens' | 'uses' | 'closes';
  /** Caller kinds that may call this operation. Default: applet and moss. */
  callers?: ServiceCallerKind[];
  /** Validates and narrows the arguments. Throws on bad input. */
  parse?: (args: unknown) => unknown;
  /** The reply when the service is switched off, instead of an error. */
  disabledReply?: () => unknown;
}

export interface HandlerContext {
  origin: CallOrigin;
  /** The renderer-chosen id of this call, for side channels keyed by call. */
  callId: string;
  /** The person's switch for this service. `none` operations run either way. */
  enabled: boolean;
  /** The grant scope of this call ('' when the operation has none). */
  scope: string;
  /** Network access for this call; refuses every host the grant does not name. */
  egress: Egress;
  /** Sends an event to the caller's frame, optionally for one session. */
  emit(event: unknown, sessionId?: string): void;
}

export interface ConsentPrompt {
  title: string;
  message: string;
  detail: string;
}

export interface ServiceHost {
  readonly id: string;
  readonly name: string;
  readonly egress: ServiceEgress;
  readonly ops: Record<string, OpSpec>;
  /**
   * The switch before the person sets it. Off unless every operation that
   * uses a resource asks the person each time (consent `each`).
   */
  readonly defaultEnabled?: boolean;
  /** The grant scope of a call. Default: '' (one grant covers the service). */
  scope?(op: string, args: unknown, caller: ServiceCaller): string;
  /** The hosts that a grant of this scope allows. Only for `remote` services. */
  destinations?(scope: string): string[];
  /** The text the person sees when a `grant` operation asks. */
  consentPrompt(caller: ServiceCaller, scope: string, destinations: string[]): ConsentPrompt;
  handle(op: string, args: unknown, ctx: HandlerContext): Promise<unknown>;
  /** Closes a session the registry is cleaning up (frame gone, grant revoked). */
  closeSession?(sessionId: string, reason: string): Promise<void>;
}

/** A stored decision of the person for one caller and scope. */
export interface ServiceGrant {
  service: string;
  /** `applet:<appletId>` or `cross-group:<toolId>`. */
  callerKey: string;
  callerName: string;
  scope: string;
  decision: 'granted' | 'denied';
  destinations: string[];
  decidedAt: number;
}

/** The state the settings UI shows. */
export interface ServicesState {
  enabled: Record<string, boolean>;
  grants: ServiceGrant[];
}

export function callerKey(caller: ServiceCaller): string {
  switch (caller.kind) {
    case 'applet':
      return `applet:${caller.appletId}`;
    case 'cross-group':
      return `cross-group:${caller.toolId}`;
    case 'moss':
      return 'moss';
  }
}

export function callerName(caller: ServiceCaller): string {
  return caller.kind === 'moss' ? 'Moss' : caller.name;
}
