import { describe, expect, it, vi } from 'vitest'
import { apiFetch } from './http'

function respondWith(response: Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => response),
  )
}

describe('API transport', () => {
  it('reports the first validation issue with its field path', async () => {
    respondWith(
      Response.json(
        {
          detail: 'Check the highlighted request fields.',
          errors: [{ location: ['body', 'catalog', 'rules', 1], message: 'Field required.' }],
        },
        { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
      ),
    )

    await expect(apiFetch('/api/v1/filters/preview')).rejects.toMatchObject({
      status: 422,
      message: expect.stringContaining('catalog.rules.1: Field required.'),
    })
  })

  it('rejects a route fallback instead of passing HTML to a JSON caller', async () => {
    respondWith(
      new Response('<html>Application</html>', { headers: { 'Content-Type': 'text/html' } }),
    )

    await expect(apiFetch('/api/v1/catalog')).rejects.toThrow('unsupported response format')
  })

  it('supports the plain-text filter and empty deletion responses', async () => {
    respondWith(
      new Response('Show\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }),
    )
    await expect(apiFetch('/api/v1/filters/compile')).resolves.toBe('Show\n')

    respondWith(new Response(null, { status: 204 }))
    await expect(apiFetch('/api/v1/presets/example')).resolves.toBeUndefined()
  })
})
