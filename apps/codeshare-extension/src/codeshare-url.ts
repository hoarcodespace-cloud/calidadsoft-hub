export function codeshareKey(value: string) {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null
  const host = url.hostname.toLowerCase()
  if (host !== 'codeshare.io' && host !== 'www.codeshare.io') return null
  const path = url.pathname.replace(/\/+$/, '')
  if (!path || path === '/') return null
  return `codeshare.io${path}`
}

export function sameCodeshare(configured: string, page: string) {
  const left = codeshareKey(configured)
  const right = codeshareKey(page)
  return !!left && left === right
}
