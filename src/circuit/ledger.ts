/** One non-renewable qualification grant; never parameterized by account, session or deployment. */
export const CIRCUIT_REQUEST_LIMIT = 60;
export const CIRCUIT_START_LIMIT = 2;
export const CIRCUIT_CLEANUP_RESERVE = 2;
export const CIRCUIT_GRANT_ID = 'control-tower-paper-qualification-2026-12-05';
export type RequestKind = 'token' | 'read' | 'start' | 'stop';
type Awaitable<T> = T | Promise<T>;

export interface CircuitBudgetSummary {
  requestLimit: number; requestsUsed: number; requestsRemaining: number;
  startLimit: number; startAttempts: number; cleanupReserve: number;
  startedSessionIds: string[]; stoppedSessionIds: string[]; unresolvedStartAttempts: number;
  /** Known Paper sessions lacking a confirmed terminal stop; survives operator-session loss. */
  outstandingPaperSessions: number;
  retryAfterMs: number | null;
}

/** Async port permits a remote transaction without weakening local SQLite admission. */
export interface CircuitLedger {
  summary(at?: number): Awaitable<CircuitBudgetSummary>;
  reserve(kind: RequestKind, at: number, idempotencyKey: string | null, subjectId: string | null): Awaitable<number>;
  finish(id: number, at: number, outcome: 'succeeded' | 'failed', httpStatus: number | null, requestId: string | null, failureCode: string | null): Awaitable<void>;
  rememberSession(id: number, sessionId: string, stopped: boolean): Awaitable<void>;
  markStopped(sessionId: string): Awaitable<void>;
  sessionAgentId(sessionId: string): Awaitable<string>;
  cooldown(until: number): Awaitable<void>;
  close(): Awaitable<void>;
}

export class CircuitTransportError extends Error {
  readonly code: string;
  readonly httpStatus: number | null;
  readonly requestId: string | null;
  readonly retryAfterMs: number | null;
  constructor(code: string, details: {httpStatus?: number | null; requestId?: string | null; retryAfterMs?: number | null} = {}) {
    super(code); this.name = 'CircuitTransportError'; this.code = code;
    this.httpStatus = details.httpStatus ?? null; this.requestId = details.requestId ?? null;
    this.retryAfterMs = details.retryAfterMs ?? null;
  }
}
