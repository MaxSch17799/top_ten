type JsonPayload = Record<string, unknown>;

export class ApiError extends Error {
  code: string;
  payload: JsonPayload;
  status: number;
  constructor(message: string, code = 'REQUEST_FAILED', payload: JsonPayload = {}, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.payload = payload;
    this.status = status;
  }
  get retryable() { return this.payload.retryable === true || this.status >= 500; }
}

export async function parseJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  if (!text) {
    if (response.ok) return {} as T;
    throw new ApiError('Empty response', 'REQUEST_FAILED', {}, response.status);
  }
  let payload: JsonPayload;
  try { payload = JSON.parse(text) as JsonPayload; }
  catch (error) {
    if (response.ok) throw error;
    throw new ApiError(response.status === 404 ? 'Lobby not found' : 'Request failed', 'REQUEST_FAILED', {}, response.status);
  }
  if (!response.ok) {
    const failure = payload && typeof payload === 'object' ? payload : {};
    throw new ApiError(String(failure.message ?? failure.error ?? 'Request failed'), String(failure.error ?? 'REQUEST_FAILED'), failure, response.status);
  }
  return payload as T;
}

export async function request<T>(input: RequestInfo, init?: RequestInit): Promise<T> {
  return parseJson<T>(await fetch(input, init));
}

/** Keep the original ID and replay metadata: an unconfirmed request may have committed. */
export const isUncertainFailure = (error: unknown): boolean => !(error instanceof ApiError) || error.retryable;
