export type ErrorCode =
  | "INVALID_COMMAND" | "NOT_FOUND" | "FORBIDDEN" | "PRIVILEGED_TARGET" | "OUT_OF_SCOPE" | "PERSONA_NOT_ALLOWED"
  | "DUPLICATE_LOGIN" | "DUPLICATE_NAME" | "INVALID_DOMAIN" | "WRONG_PROVIDER" | "NO_CHANGE"
  | "DYNAMIC_GROUP" | "ROLE_ASSIGNABLE_TYPE" | "ALREADY_MEMBER" | "NOT_MEMBER" | "SELF_TARGET"
  | "NOT_ELIGIBLE" | "JUSTIFICATION_REQUIRED" | "MFA_REQUIRED" | "DURATION_EXCEEDED" | "ALREADY_ACTIVE"
  | "SELF_APPROVAL" | "NOT_PENDING" | "INVALID_CIDR" | "CONTRADICTORY_POLICY" | "UNSUPPORTED_FIELD"
  | "OU_CYCLE" | "OU_REQUIRED" | "FEATURE_UNAVAILABLE" | "TICKET_INCOMPLETE" | "TICKET_CLOSED" | "NO_TICKET" | "TOO_SOON";

export type LabError = { code: ErrorCode; message: string; next?: string };

/** Thrown inside handlers only; dispatch converts it to a Result. */
export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly next?: string;
  constructor(code: ErrorCode, message: string, next?: string) {
    super(message);
    this.code = code;
    this.next = next;
  }
}

/** Codes that represent an authorization refusal rather than bad input. */
export const DENIAL_CODES: ReadonlySet<ErrorCode> = new Set([
  "FORBIDDEN", "PRIVILEGED_TARGET", "OUT_OF_SCOPE", "PERSONA_NOT_ALLOWED", "SELF_APPROVAL",
  "NOT_ELIGIBLE", "MFA_REQUIRED", "JUSTIFICATION_REQUIRED",
]);
