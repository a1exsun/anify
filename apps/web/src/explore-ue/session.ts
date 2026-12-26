const PRIVATE_APARTMENT = 'https://ue-preview.anify.ai/?sw=0';
const PREVIEW = 'https://preview.anify.ai';

type User = { uid: string; getIdToken(): Promise<string> };

/** One lease per mounted apartment. A stale token must never authorize the next player. */
export function startApartmentSession(
  pageOrigin: string, url: string, uid: string, currentUser: () => User | null,
  ready: () => void, failed: (reason: string) => void, request = fetch,
) {
  if (url !== PRIVATE_APARTMENT) {
    if (pageOrigin === PREVIEW || new URL(url).origin === new URL(PRIVATE_APARTMENT).origin) failed('origin');
    else ready();
    return () => {};
  }
  if (pageOrigin !== PREVIEW) {
    failed('origin');
    return () => {};
  }

  let attempt: AbortController;
  let timer: ReturnType<typeof setTimeout>;
  let running = false;
  function stop() {
    clearTimeout(timer);
    attempt.abort();
  }
  function fail(reason = 'identity') {
    stop();
    failed(reason);
  }
  async function renew() {
    const { signal } = attempt = new AbortController();
    // No answer says nothing about the player, as when a phone wakes before its network. The next try comes soon,
    // because without a session the host refuses the files that a running apartment still reads.
    function miss(reason: string) {
      if (signal.aborted) return;
      if (!running || currentUser()?.uid !== uid) return fail(reason);
      stop();
      timer = setTimeout(renew, 60_000);
    }
    timer = setTimeout(() => miss('timeout'), 30_000);
    let stage = 'token';
    try {
      const user = currentUser();
      if (!user || user.uid !== uid) return fail();
      const token = await user.getIdToken();
      if (signal.aborted) return;
      if (!token || currentUser()?.uid !== uid) return fail();
      stage = 'network';
      const response = await request('https://ue-preview.anify.ai/session', {
        method: 'POST', credentials: 'include', cache: 'no-store', redirect: 'error', signal,
        headers: { Authorization: `Bearer ${token}` },
      });
      if (signal.aborted) return;
      if (currentUser()?.uid !== uid) return fail();
      if (response.status !== 204) return fail('http-' + response.status);
      clearTimeout(timer);
      timer = setTimeout(renew, 10 * 60_000);
      running = true;
      ready();
    } catch {
      miss(stage);
    }
  }
  void renew();
  return stop;
}
