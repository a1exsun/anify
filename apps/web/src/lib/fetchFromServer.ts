import i18n from '@/i18n';
import type { CurrentAuthUser } from '@/lib/auth/current-user';
import { ServerUnreachableError } from '@/lib/api-error';

/** The browser reports a failed connection in its own words ("Failed to fetch"), which are not for players. */
export async function fetchFromServer(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    throw new ServerUnreachableError(i18n.t('common.globalApiError.network'), { cause: error });
  }
}

/** A token is renewed over the network every hour, and Firebase also has words of its own for a failed connection. */
export async function readIdToken(user: CurrentAuthUser, renew = false): Promise<string> {
  try {
    return await user.getIdToken(renew);
  } catch (error) {
    if ((error as { code?: unknown }).code !== 'auth/network-request-failed') throw error;
    throw new ServerUnreachableError(i18n.t('common.globalApiError.network'), { cause: error });
  }
}
