export const HAT_STEWARD_OPERATION_TIMEOUT_MS = 45_000;

export function createHatStewardDeadline(
  timeoutMs = HAT_STEWARD_OPERATION_TIMEOUT_MS,
) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error("Hat Steward operation timeout must be positive.");
  }

  return Date.now() + timeoutMs;
}

export function getHatStewardRequestTimeoutMs(
  deadlineMs: number,
  requestTimeoutMs: number,
) {
  const remainingMs = Math.floor(deadlineMs - Date.now());

  if (remainingMs <= 0) {
    throw new Error("Hat Steward operation deadline exceeded.");
  }

  return Math.max(1, Math.min(requestTimeoutMs, remainingMs));
}
