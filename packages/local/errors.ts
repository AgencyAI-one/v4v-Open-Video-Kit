import { ZodError } from "zod";

export type ErrorCode = "INVALID_INPUT" | "CONFLICT" | "NOT_FOUND" | "MISSING_ASSET" | "UNSUPPORTED_CAPABILITY" | "RENDER_FAILED" | "RENDER_TIMEOUT" | "CANCELLED" | "IO_ERROR" | "CLOUD_ERROR";
export class KitError extends Error {
  constructor(public code: ErrorCode, message: string, public status = 422, public details?: unknown) { super(message); this.name = "KitError"; }
}
export function errorResult(error: unknown) {
  if (error instanceof KitError) return { error: { code: error.code, message: error.message, ...(error.details === undefined ? {} : { details: error.details }) } };
  if (error instanceof ZodError) return { error: { code: "INVALID_INPUT", message: error.issues.length === 1 && error.issues[0].code === "custom" ? error.issues[0].message : "Input validation failed.", details: error.issues } };
  return { error: { code: "IO_ERROR", message: error instanceof Error ? error.message : String(error) } };
}
