import type { CurrentAuthUser } from "@/lib/auth/current-user";

let warmedUid: string | null = null;

/** One best-effort warmup per signed-in user during this page load. */
export async function warmCodexShellForUser(
  user: Pick<CurrentAuthUser, "uid" | "getIdToken"> | null,
  requestReady: (token: string, signal: AbortSignal) => Promise<void>,
): Promise<void> {
  const uid = user?.uid ?? null;
  if (uid === warmedUid) return;
  warmedUid = uid;
  if (!user) return;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  try {
    const token = await user.getIdToken();
    if (controller.signal.aborted || warmedUid !== uid) return;
    await requestReady(token, controller.signal);
  } catch {
    // Optional startup optimization. A later run still starts its container normally.
  } finally {
    clearTimeout(timeout);
  }
}
