import type { AppLocaleBundle } from '../types'

const localeBundleCache = new Map<string, AppLocaleBundle>()

export async function fetchAppLocales(
  localeUrls?: Record<string, string> | null
): Promise<Record<string, AppLocaleBundle> | null> {
  if (!localeUrls || typeof localeUrls !== 'object') return null

  const entries = Object.entries(localeUrls).filter(
    ([code, url]) => typeof code === 'string' && typeof url === 'string' && url.length > 0
  )
  if (entries.length === 0) return null

  const results: Record<string, AppLocaleBundle> = {}
  await Promise.all(
    entries.map(async ([code, url]) => {
      const cached = localeBundleCache.get(url)
      if (cached) {
        results[code] = cached
        return
      }
      try {
        const res = await fetch(url, { headers: { Accept: 'application/json' } })
        if (!res.ok) return
        const data = (await res.json()) as AppLocaleBundle
        if (data && typeof data === 'object' && data.hooks && typeof data.hooks === 'object') {
          localeBundleCache.set(url, data)
          results[code] = data
        }
      } catch {
        // Ignore individual locale fetch failures so install still succeeds with manifest defaults
      }
    })
  )

  return Object.keys(results).length > 0 ? results : null
}
