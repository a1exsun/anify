import i18n from '@/i18n';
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
