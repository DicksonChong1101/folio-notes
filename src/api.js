export async function request(path = '', method = 'GET', body) {
  const response = await fetch('/api/notes' + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12000)
  })
  if (response.status === 204) return
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Request failed.')
  return data
}
