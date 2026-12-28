import i18n from '@/i18n';
import { getCurrentAuthUser } from '@/lib/auth/current-user';
import { useGlobalRequestErrorStore } from '@/stores/globalRequestErrorStore';
import { ApiRequestError, EMAIL_NOT_VERIFIED, describeApiError, parseApiErrorPayload } from '@/lib/api-error';
import { fetchFromServer, readIdToken } from '@/lib/fetchFromServer';

interface ApiOptions extends RequestInit {
    headers?: Record<string, string>;
    idempotencyKey?: string;
    suppressGlobalError?: boolean;
}

const request = async (endpoint: string, options: ApiOptions = {}) => {
        const { idempotencyKey, suppressGlobalError, ...requestOptions } = options;

        // Snapshot the current user once so auth headers stay consistent
        // during startup races around auth hydration.
        const user = getCurrentAuthUser();

        const headers: Record<string, string> = {
            // The browser names the type of a form itself, with the border between its parts.
            ...!(options.body instanceof FormData) && { 'Content-Type': 'application/json' },
            ...options.headers,
        };

        if (idempotencyKey) {
            headers['Idempotency-Key'] = idempotencyKey;
        }

        let response: Response;
        try {
            if (user) headers['Authorization'] = `Bearer ${await readIdToken(user)}`;
            response = await fetchFromServer(`/api${endpoint}`, {
                ...requestOptions,
                headers,
            });
        } catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            if (!suppressGlobalError && !requestOptions.signal?.aborted) {
                useGlobalRequestErrorStore.getState().report({
                    detail,
                    endpoint,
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
                    endpoint,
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
