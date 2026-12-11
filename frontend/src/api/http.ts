export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await globalThis.fetch(url, options)
  if (!response.ok) {
    const problem: unknown = await response.json().catch(() => undefined)
    const detail =
      typeof problem === 'object' &&
      problem !== null &&
      'detail' in problem &&
      typeof problem.detail === 'string'
        ? problem.detail
        : `Request failed (${response.status}).`
    throw new ApiError(response.status, detail)
  }
  if (response.status === 204) return undefined as T
  if (response.headers.get('content-type')?.includes('application/json')) {
    return response.json() as Promise<T>
  }
  return response.text() as Promise<T>
}
