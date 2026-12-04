const localApps = new Set(['http://localhost:3000', 'http://127.0.0.1:3000'])

export function allowedCollabOrigin(origin: string | undefined, appOrigin = 'http://localhost:3000') {
  if (!origin) return true
  if (origin === appOrigin || localApps.has(origin)) return true
  return /^chrome-extension:\/\/[a-p]{32}$/.test(origin)
}
