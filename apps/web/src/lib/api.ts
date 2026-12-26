import i18n from '@/i18n';
import { getCurrentAuthUser } from '@/lib/auth/current-user';
import { getApiBaseUrl } from '@/lib/server-url';
import { useGlobalRequestErrorStore } from '@/stores/globalRequestErrorStore';
import { ApiRequestError, EMAIL_NOT_VERIFIED, describeApiError, parseApiErrorPayload } from '@/lib/api-error';
import { fetchFromServer } from '@/lib/fetchFromServer';

interface ApiOptions extends RequestInit {
    headers?: Record<string, string>;
    idempotencyKey?: string;
    suppressGlobalError?: boolean;
}

const request = async (endpoint: string, options: ApiOptions = {}) => {
        const { idempotencyKey, suppressGlobalError, ...requestOptions } = options;
        const baseUrl = getApiBaseUrl();

        // Snapshot the current user once so auth headers stay consistent
        // during startup races around auth hydration.
        const user = getCurrentAuthUser();
        const token = user ? await user.getIdToken() : null;

        const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            ...options.headers,
        };

        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }
        if (idempotencyKey) {
            headers['Idempotency-Key'] = idempotencyKey;
        }

        const cleanBase = baseUrl.replace(/\/$/, '');
        const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;

        let response: Response;
        try {
            response = await fetchFromServer(`${cleanBase}${cleanEndpoint}`, {
                ...requestOptions,
                headers,
            });
        } catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            if (!suppressGlobalError && !requestOptions.signal?.aborted) {
                useGlobalRequestErrorStore.getState().report({
                    detail,
                    endpoint: cleanEndpoint,
                });
            }
            throw error;
        }

        if (getCurrentAuthUser()?.uid !== user?.uid) {
            throw new Error('Discarded a response for a previous authenticated user.');
        }

        if (!response.ok) {
            const errorBody = parseApiErrorPayload(await response.text().catch(() => ''));
            const reason = describeApiError(errorBody, response.status);
            const detail = reason === EMAIL_NOT_VERIFIED ? i18n.t('common.globalApiError.emailNotVerified') : reason;
            if (!suppressGlobalError) {
                useGlobalRequestErrorStore.getState().report({
                    detail,
                    endpoint: cleanEndpoint,
                    status: response.status,
                });
            }
            throw new ApiRequestError(detail, response.status, errorBody);
        }

        const contentType = response.headers.get('content-type');
        if (contentType && contentType.includes('application/json')) {
            return response.json();
        }
        return response.text();
};

export const api = {
    request,
};
