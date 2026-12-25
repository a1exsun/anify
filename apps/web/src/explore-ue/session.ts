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

  const controller = new AbortController();
  const { signal } = controller;
  let timer: ReturnType<typeof setTimeout>;
  function stop() {
    clearTimeout(timer);
    controller.abort();
  }
  function fail(reason = 'identity') {
    if (signal.aborted) return;
    stop();
    failed(reason);
  }
  async function renew() {
    timer = setTimeout(() => fail('timeout'), 30_000);
    let stage = 'token';
    try {
      const user = currentUser();
      if (!user || user.uid !== uid) return fail();
      const token = await user.getIdToken();
      if (signal.aborted || !token || currentUser()?.uid !== uid) return fail();
      stage = 'network';
      const response = await request('https://ue-preview.anify.ai/session', {
        method: 'POST', credentials: 'include', cache: 'no-store', redirect: 'error', signal,
        headers: { Authorization: `Bearer ${token}` },
      });
      if (signal.aborted || currentUser()?.uid !== uid) return fail();
      if (response.status !== 204) return fail('http-' + response.status);
      clearTimeout(timer);
      timer = setTimeout(renew, 10 * 60_000);
      ready();
    } catch {
      fail(stage);
    }
  }
  void renew();
  return stop;
}
