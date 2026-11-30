import axios from 'axios';

export type ApiErrorBody = {
  error?: string | { message?: string };
  details?: unknown;
  message?: string;
};

/** Turns an API error body into readable text, handling both `{ error: string }` and `{ error: { message } }` shapes. */
export const describeApiError = (data: ApiErrorBody | undefined, fallback: string): string => {
  if (!data) return fallback;

  const base =
    typeof data.error === 'string'
      ? data.error
      : typeof data.error?.message === 'string'
        ? data.error.message
        : typeof data.message === 'string'
          ? data.message
          : fallback;

  if (typeof data.details === 'string' && data.details.trim() !== '') {
    return data.details;
  }

  const details = Array.isArray(data.details)
    ? data.details
        .map((item) => {
          if (typeof item === 'string') return item;
          if (item && typeof item === 'object' && 'message' in item) {
            const path =
              'instancePath' in item && typeof item.instancePath === 'string' ? item.instancePath.replace(/^\//, '') : '';
            return `${path ? `${path}: ` : ''}${String((item as { message?: unknown }).message ?? '')}`.trim();
          }
          return '';
        })
        .filter(Boolean)
    : [];

  return details.length > 0 ? `${base} ${details.join('. ')}` : base;
};

/** Readable message for any thrown error from an API call. */
export const errorMessage = (err: unknown, fallback: string): string => {
  if (axios.isAxiosError(err)) {
    if (!err.response) return 'Cannot reach the server. Check that the API is running and try again.';
    return describeApiError(err.response.data as ApiErrorBody | undefined, fallback);
  }
  return err instanceof Error && err.message ? err.message : fallback;
};
