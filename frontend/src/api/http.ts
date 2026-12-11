import { z } from 'zod'

const problemResponse = z.object({
  detail: z.string().optional(),
  errors: z
    .array(
      z.object({
        location: z.array(z.union([z.string(), z.number()])),
        message: z.string(),
      }),
    )
    .nullish(),
})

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
    const problem = problemResponse.safeParse(await response.json().catch(() => undefined))
    const detail = problem.data?.detail ?? `Request failed (${response.status}).`
    const issue = problem.data?.errors?.[0]
    const location = issue?.location[0] === 'body' ? issue.location.slice(1) : issue?.location
    const field = location?.join('.')
    throw new ApiError(
      response.status,
      issue ? `${detail} ${field ? `${field}: ` : ''}${issue.message}` : detail,
    )
  }
  if (response.status === 204) return undefined as T
  const mediaType = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
  if (mediaType === 'application/json' || mediaType?.endsWith('+json')) {
    return response.json() as Promise<T>
  }
  if (mediaType === 'text/plain') return response.text() as Promise<T>
  throw new ApiError(response.status, 'The server returned an unsupported response format.')
}
