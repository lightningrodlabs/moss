// Host services: capabilities that only the Moss host can provide, that may
// be absent, and that the person must agree to. Every service speaks the same
// envelope: a call `{ service, op, args }` that resolves with a reply (and,
// for streams, transferred MessagePorts), and events `{ service, sessionId?,
// event }` pushed from the host. Typed facades (`localModels`,
// `captureAudioSources`, `membrane`) are built on `ServiceTransport`, so they
// can be unit-tested without an iframe.

export type ServiceId = string;

export type UnsubscribeFn = () => void;

/**
 * How the person agrees to an operation.
 * - `none`: reads what the service can do; uses no resource, sends nothing.
 * - `grant`: asked once per caller and scope, remembered, revocable in Settings.
 * - `each`: the host asks on every call with its own UI (a picker, a preview).
 */
export type ServiceConsentMode = 'none' | 'grant' | 'each';

/** Whether the service can send data off this device. */
export type ServiceEgress = 'local' | 'remote';

export interface ServiceOpDescription {
  name: string;
  consent: ServiceConsentMode;
}

export interface ServiceDescription {
  id: ServiceId;
  name: string;
  /** The person's global switch for this service. Off by default. */
  enabled: boolean;
  egress: ServiceEgress;
  ops: ServiceOpDescription[];
}

export interface ServiceCall {
  service: ServiceId;
  op: string;
  args?: unknown;
}

export interface ServiceReply {
  result: unknown;
  /** Ports the host transferred with the reply (stream services only). */
  ports: readonly MessagePort[];
}

export interface ServiceEventEnvelope {
  service: ServiceId;
  /** Set when the event belongs to one session. */
  sessionId?: string;
  event: unknown;
}

/**
 * The seam between the typed facades and the host. The applet iframe backs it
 * with postMessage; tests back it with `fakeServiceTransport`.
 */
export interface ServiceTransport {
  call(call: ServiceCall): Promise<ServiceReply>;
  /** Every service event that reaches this frame, for every service. */
  subscribe(callback: (event: ServiceEventEnvelope) => void): UnsubscribeFn;
}

/** The pseudo service id that addresses the registry itself. */
export const SERVICE_REGISTRY_ID = '*';

/** Calls an operation and returns only its result. */
export async function callService(
  transport: ServiceTransport,
  service: ServiceId,
  op: string,
  args?: unknown,
): Promise<unknown> {
  return (await transport.call({ service, op, args })).result;
}

/**
 * Subscribes to the events of one service. A throwing listener does not stop
 * delivery to the others.
 */
export function serviceEventsFor(
  transport: ServiceTransport,
  service: ServiceId,
  callback: (event: ServiceEventEnvelope) => void,
): UnsubscribeFn {
  return transport.subscribe((envelope) => {
    if (envelope.service !== service) return;
    try {
      callback(envelope);
    } catch (e) {
      console.warn(`[services] ${service} event listener threw`, e);
    }
  });
}

/** Lists the services this host offers, with the person's switch for each. */
export async function describeServices(
  transport: ServiceTransport,
): Promise<ServiceDescription[]> {
  const reply = await callService(transport, SERVICE_REGISTRY_ID, 'describe');
  if (!Array.isArray(reply) || !reply.every(isServiceDescription)) {
    throw new Error(`Bad describe reply: ${JSON.stringify(reply)}`);
  }
  return reply;
}

export function isServiceDescription(v: unknown): v is ServiceDescription {
  if (!isRecord(v)) return false;
  return (
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    typeof v.enabled === 'boolean' &&
    (v.egress === 'local' || v.egress === 'remote') &&
    Array.isArray(v.ops) &&
    v.ops.every(
      (op) =>
        isRecord(op) &&
        typeof op.name === 'string' &&
        (op.consent === 'none' || op.consent === 'grant' || op.consent === 'each'),
    )
  );
}

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/**
 * The `services` entry of WeaveClient: discovery only. Each service has its
 * own typed facade.
 */
export interface ServicesApi {
  describe(): Promise<ServiceDescription[]>;
}

export interface FakeServiceTransport extends ServiceTransport {
  calls: ServiceCall[];
  emit(event: ServiceEventEnvelope): void;
}

/**
 * An in-memory transport for tests of code built on `ServiceTransport`.
 * `reply` returns the result for a call, or throws to reject it.
 */
export function fakeServiceTransport(
  opts: {
    reply?: (call: ServiceCall) => unknown | Promise<unknown>;
    ports?: (call: ServiceCall) => readonly MessagePort[];
  } = {},
): FakeServiceTransport {
  const subscribers = new Set<(event: ServiceEventEnvelope) => void>();
  const calls: ServiceCall[] = [];
  return {
    calls,
    emit: (event) => [...subscribers].forEach((cb) => cb(event)),
    call: async (call) => {
      calls.push(call);
      const result = opts.reply ? await opts.reply(call) : undefined;
      return { result, ports: opts.ports ? opts.ports(call) : [] };
    },
    subscribe: (cb) => {
      subscribers.add(cb);
      return () => subscribers.delete(cb);
    },
  };
}
