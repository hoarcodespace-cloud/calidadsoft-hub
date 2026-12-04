export function hubOrigin(value: string) {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new Error('Enter the Calidad address, such as http://localhost:3000.')
  }
  if (url.username || url.password) throw new Error('The Calidad address cannot include a password.')
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Calidad must be an http or https address.')
  if (url.protocol === 'http:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
    throw new Error('Use https, or http on localhost.')
  }
  return url.origin
}

export function collabSocketUrl(value: string) {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('The collaboration address was not valid.')
  }
  if (url.username || url.password) throw new Error('The collaboration address was not valid.')
  if (url.protocol !== 'ws:' && url.protocol !== 'wss:') throw new Error('The collaboration address was not a WebSocket URL.')
  if (url.protocol === 'ws:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
    throw new Error('The extension only uses ws on localhost. Use wss for a remote collaboration server.')
  }
  return `${url.protocol}//${url.host}`
}

export async function calidadGet<T>(hub: string, path: string): Promise<T> {
  const response = await fetch(`${hubOrigin(hub)}${path}`)
  if (!response.ok) throw new Error(await readError(response))
  return (await response.json()) as T
}

export async function calidadPost<T>(hub: string, path: string, body: unknown): Promise<T> {
  const response = await fetch(`${hubOrigin(hub)}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(await readError(response))
  return (await response.json()) as T
}

async function readError(response: Response) {
  try {
    const body = (await response.json()) as { error?: unknown }
    if (typeof body.error === 'string' && body.error.trim()) return body.error
  } catch {
    // The status line is enough when the body is not JSON.
  }
  return `Calidad returned ${response.status}.`
}
