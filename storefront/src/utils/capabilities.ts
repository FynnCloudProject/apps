import type {
  AppManifest,
  AppManifestAiTool,
  AppManifestAiToolParam,
  AppManifestSearchHook,
  CatalogApp
} from '../types'

export interface NormalizedAiToolParam {
  name: string
  typeLabel: string
  description: string
  required: boolean
  enumValues: string[]
}

export interface NormalizedAiTool {
  name: string
  title: string
  description: string
  sideEffect: 'read' | 'write'
  requiresConfirmation: boolean
  params: NormalizedAiToolParam[]
  requiredCount: number
}

export interface NormalizedAiTools {
  endpoint: string
  tools: NormalizedAiTool[]
  readCount: number
  writeCount: number
  confirmationCount: number
}

export interface NormalizedNativeConfig {
  redirectUris: string[]
  pushGateways: string[]
}

export interface NormalizedWebhooksConfig {
  endpoint: string
  events: string[]
}

export interface CapabilityBadge {
  key: string
  label: string
  icon: string
  highlight?: boolean
  anchor?: string
}

const ACRONYMS = new Set([
  'ai',
  'api',
  'dm',
  'http',
  'https',
  'ics',
  'id',
  'ids',
  'json',
  'oauth',
  'pdf',
  'pkce',
  'rss',
  'rtc',
  'sql',
  'svg',
  'ui',
  'url',
  'urls',
  'uuid',
  'xml',
  'zip'
])

export function formatToolName(name: string): string {
  const parts = name.split('_').filter(Boolean)
  if (parts.length === 0) return name
  return parts
    .map((part, idx) => {
      const lower = part.toLowerCase()
      if (ACRONYMS.has(lower)) return lower.toUpperCase()
      if (idx === 0) return lower.charAt(0).toUpperCase() + lower.slice(1)
      return lower
    })
    .join(' ')
}

export function formatParamType(param: AppManifestAiToolParam): string {
  if (param.type === 'array' && param.items?.type) {
    return `${param.items.type}[]`
  }
  return param.type || 'string'
}

export function toolRequiresConfirmation(tool: AppManifestAiTool): boolean {
  if (typeof tool.requires_confirmation === 'boolean') {
    return tool.requires_confirmation
  }
  return tool.side_effect === 'write'
}

export function getAiTools(manifest?: AppManifest | null): NormalizedAiTools | null {
  const ai = manifest?.hooks?.ai_tools
  if (!ai || !Array.isArray(ai.tools) || ai.tools.length === 0) return null

  const tools: NormalizedAiTool[] = ai.tools
    .filter((t): t is AppManifestAiTool => Boolean(t && typeof t.name === 'string' && typeof t.description === 'string'))
    .map((tool) => {
      const sideEffect: 'read' | 'write' = tool.side_effect === 'write' ? 'write' : 'read'
      const requiresConfirmation = toolRequiresConfirmation(tool)
      const requiredSet = new Set(Array.isArray(tool.parameters?.required) ? tool.parameters.required : [])
      const properties = tool.parameters?.properties || {}

      const params: NormalizedAiToolParam[] = Object.entries(properties).map(([paramName, param]) => ({
        name: paramName,
        typeLabel: formatParamType(param),
        description: param.description || '',
        required: requiredSet.has(paramName),
        enumValues: Array.isArray(param.enum) ? param.enum.filter((v): v is string => typeof v === 'string') : []
      }))

      return {
        name: tool.name,
        title: formatToolName(tool.name),
        description: tool.description,
        sideEffect,
        requiresConfirmation,
        params,
        requiredCount: params.filter((p) => p.required).length
      }
    })

  if (tools.length === 0) return null

  return {
    endpoint: typeof ai.endpoint === 'string' ? ai.endpoint : '/api/ai/tools',
    tools,
    readCount: tools.filter((t) => t.sideEffect === 'read').length,
    writeCount: tools.filter((t) => t.sideEffect === 'write').length,
    confirmationCount: tools.filter((t) => t.requiresConfirmation).length
  }
}

export function getSearchHook(manifest?: AppManifest | null): AppManifestSearchHook | null {
  const search = manifest?.hooks?.search
  if (!search || typeof search.endpoint !== 'string' || !search.endpoint) return null
  return search
}

export function hasPublicPages(manifest?: AppManifest | null): boolean {
  return manifest?.ui?.public_pages === true
}

export function getNativeConfig(manifest?: AppManifest | null): NormalizedNativeConfig | null {
  const native = manifest?.native
  if (!native) return null

  const redirectUris = Array.isArray(native.oauth?.redirect_uris)
    ? native.oauth.redirect_uris.filter((u): u is string => typeof u === 'string' && u.length > 0)
    : []
  const pushGateways = Array.isArray(native.push?.gateways)
    ? native.push.gateways.filter((u): u is string => typeof u === 'string' && u.length > 0)
    : []

  if (redirectUris.length === 0 && pushGateways.length === 0) return null
  return { redirectUris, pushGateways }
}

export function getWebhooksConfig(manifest?: AppManifest | null): NormalizedWebhooksConfig | null {
  const webhooks = manifest?.webhooks
  if (!webhooks || !Array.isArray(webhooks.events)) return null
  const events = webhooks.events.filter((e): e is string => typeof e === 'string' && e.length > 0)
  if (events.length === 0) return null
  return {
    endpoint: typeof webhooks.endpoint === 'string' && webhooks.endpoint ? webhooks.endpoint : '/api/events/webhook',
    events
  }
}

export function describeWebhookEvents(events: string[]): string {
  const domainOrder = ['file', 'user', 'group']
  const domainSet = new Set<string>()
  for (const evt of events) {
    const prefix = evt.split('.')[0]?.toLowerCase()
    if (prefix && domainOrder.includes(prefix)) {
      domainSet.add(prefix)
    }
  }
  const domains = domainOrder.filter((d) => domainSet.has(d))
  if (domains.length === 1) {
    return `Subscribes to signed ${domains[0]} events from FynnCloud`
  }
  if (domains.length === 2) {
    return `Subscribes to signed ${domains[0]} and ${domains[1]} events from FynnCloud`
  }
  if (domains.length === 3) {
    return `Subscribes to signed ${domains[0]}, ${domains[1]}, and ${domains[2]} events from FynnCloud`
  }
  return 'Subscribes to signed system events from FynnCloud'
}

export function getCardCapabilityBadges(manifest?: AppManifest | null): CapabilityBadge[] {
  if (!manifest) return []
  const badges: CapabilityBadge[] = []

  const aiTools = getAiTools(manifest)
  if (aiTools) {
    badges.push({
      key: 'ai-tools',
      label: 'Ask AI',
      icon: 'heroicons:sparkles-20-solid',
      highlight: true
    })
  }

  if (getSearchHook(manifest)) {
    badges.push({
      key: 'search',
      label: 'Search',
      icon: 'heroicons:magnifying-glass-20-solid'
    })
  }

  const publicPages = hasPublicPages(manifest)
  if (publicPages) {
    badges.push({
      key: 'public-pages',
      label: 'Public pages',
      icon: 'heroicons:globe-alt-20-solid'
    })
  }

  if (getNativeConfig(manifest)) {
    badges.push({
      key: 'native',
      label: 'Companion app',
      icon: 'heroicons:device-phone-mobile-20-solid'
    })
  }

  if (Array.isArray(manifest.hooks?.file_actions) && manifest.hooks.file_actions.length > 0) {
    badges.push({
      key: 'file-actions',
      label: 'File actions',
      icon: 'heroicons:document-text-20-solid'
    })
  }

  if (Array.isArray(manifest.hooks?.new_file) && manifest.hooks.new_file.length > 0) {
    badges.push({
      key: 'new-file',
      label: 'New files',
      icon: 'heroicons:document-plus-20-solid'
    })
  }

  if (!publicPages && Array.isArray(manifest.gateway?.public_paths) && manifest.gateway.public_paths.length > 0) {
    badges.push({
      key: 'public-gateway',
      label: 'Public gateway',
      icon: 'heroicons:globe-alt-20-solid'
    })
  }

  if (getWebhooksConfig(manifest)) {
    badges.push({
      key: 'webhooks',
      label: 'Webhooks',
      icon: 'heroicons:bolt-20-solid'
    })
  }

  return badges
}

export function getHighlightCapabilityBadges(manifest?: AppManifest | null): CapabilityBadge[] {
  if (!manifest) return []
  const badges: CapabilityBadge[] = []

  const aiTools = getAiTools(manifest)
  if (aiTools) {
    const count = aiTools.tools.length
    badges.push({
      key: 'ai-tools',
      label: `Ask AI · ${count} ${count === 1 ? 'tool' : 'tools'}`,
      icon: 'heroicons:sparkles-20-solid',
      highlight: true,
      anchor: '#ask-ai-tools'
    })
  }

  if (getSearchHook(manifest)) {
    badges.push({
      key: 'search',
      label: 'Unified Search',
      icon: 'heroicons:magnifying-glass-20-solid',
      anchor: '#works-with-fynncloud'
    })
  }

  if (hasPublicPages(manifest)) {
    badges.push({
      key: 'public-pages',
      label: 'Public pages',
      icon: 'heroicons:globe-alt-20-solid',
      anchor: '#works-with-fynncloud'
    })
  }

  if (getNativeConfig(manifest)) {
    badges.push({
      key: 'native',
      label: 'Companion app',
      icon: 'heroicons:device-phone-mobile-20-solid',
      anchor: '#works-with-fynncloud'
    })
  }

  return badges
}

function matchesKeyword(keywords: string[], query: string): boolean {
  if (query.length < 2) return false
  return keywords.some((kw) => kw === query || kw.startsWith(query))
}

export function matchesCapabilitySearch(app: CatalogApp, query: string): boolean {
  const m = app.manifest
  if (!m) return false

  const ai = getAiTools(m)
  if (ai) {
    if (matchesKeyword(['ai', 'ask ai', 'ai tools'], query)) {
      return true
    }
    for (const tool of ai.tools) {
      if (
        tool.name.toLowerCase().includes(query) ||
        tool.title.toLowerCase().includes(query) ||
        tool.description.toLowerCase().includes(query)
      ) {
        return true
      }
    }
  }

  const searchHook = getSearchHook(m)
  if (searchHook) {
    if (
      matchesKeyword(['search', 'unified search'], query) ||
      (searchHook.label || '').toLowerCase().includes(query)
    ) {
      return true
    }
  }

  if (hasPublicPages(m) && matchesKeyword(['public pages', 'guest'], query)) {
    return true
  }

  const native = getNativeConfig(m)
  if (native) {
    if (matchesKeyword(['native', 'companion', 'oauth', 'pkce', 'push'], query)) return true
    if (native.redirectUris.some((u) => u.toLowerCase().includes(query))) return true
    if (native.pushGateways.some((g) => g.toLowerCase().includes(query))) return true
  }

  const webhooks = getWebhooksConfig(m)
  if (webhooks) {
    if (matchesKeyword(['webhooks', 'events'], query)) return true
    if (webhooks.events.some((e) => e.toLowerCase().includes(query))) return true
  }

  if (Array.isArray(m.hooks?.file_actions)) {
    for (const action of m.hooks.file_actions) {
      if (
        (action.label || '').toLowerCase().includes(query) ||
        (Array.isArray(action.extensions) && action.extensions.some((ext) => ext.toLowerCase().includes(query)))
      ) {
        return true
      }
    }
  }

  if (Array.isArray(m.hooks?.new_file)) {
    for (const nf of m.hooks.new_file) {
      if (
        (nf.label || '').toLowerCase().includes(query) ||
        (nf.extension || '').toLowerCase().includes(query)
      ) {
        return true
      }
    }
  }

  if (Array.isArray(m.integrations)) {
    for (const comp of m.integrations) {
      if ((comp.app || '').toLowerCase().includes(query)) {
        return true
      }
    }
  }

  return false
}
