/**
 * Lets one message through per run. Sending is blocked while a run is in
 * progress, and between a send and useChat's status leaving "ready" (a
 * quick second Enter would otherwise send again before the status flips).
 */
export function createSendGuard() {
  let pending = false;
  return {
    /** Whether a send now would be blocked (no state change). */
    blocks({ inProgress }: { inProgress: boolean }): boolean {
      return inProgress || pending;
    },
    /** Whether to send now; when true, the send counts as pending. */
    trySend({ inProgress }: { inProgress: boolean }): boolean {
      if (inProgress || pending) return false;
      pending = true;
      return true;
    },
    /** Call on every change of useChat's status: the send was picked up. */
    statusChanged(): void {
      pending = false;
    },
  };
}
