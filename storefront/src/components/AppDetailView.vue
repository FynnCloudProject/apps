<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import type { CatalogApp, InstalledAppInfo } from '../types'
import { getCachedReadmeHtml, fetchReadmeHtml } from '../composables/useCatalog'
import { safeSetMarkdownHtml } from '../utils/sanitize'
import { isCompatible as checkCompatible } from '../utils/compatibility'
import {
  describeWebhookEvents,
  getAiTools,
  getHighlightCapabilityBadges,
  getNativeConfig,
  getSearchHook,
  getWebhooksConfig,
  hasPublicPages
} from '../utils/capabilities'
import AppVectorIcon from './AppVectorIcon.vue'
import AppButton from './AppButton.vue'
import AppIcon from './AppIcon.vue'
import ScreenshotLightbox from './ScreenshotLightbox.vue'

const props = defineProps<{
  app: CatalogApp
  catalogApps?: CatalogApp[]
  installedInfo: InstalledAppInfo | null
  isInstalling: boolean
  hostVersion?: string | null
  hostApiVersion?: string | null
  isEmbedded: boolean
}>()

const emit = defineEmits<{
  (e: 'back'): void
  (e: 'selectCategory', category: string): void
  (e: 'selectApp', appId: string): void
  (e: 'install', app: CatalogApp): void
  (e: 'open', app: CatalogApp): void
}>()

const readmeHtml = ref<string>(getCachedReadmeHtml(props.app?.readme_url) ?? '')
const readmeContainerRef = ref<HTMLElement | null>(null)
const loadingReadme = ref(false)
let readmeRenderGen = 0
const showAllPermissions = ref(false)

const activeImageIndex = ref(0)
const isLightboxOpen = ref(false)
const lightboxIndex = ref(0)

const allImages = computed<string[]>(() => {
  if (!props.app) return []
  const list: string[] = []
  if (props.app.hero_url) list.push(props.app.hero_url)
  if (Array.isArray(props.app.gallery)) {
    for (const g of props.app.gallery) {
      if (!list.includes(g)) list.push(g)
    }
  }
  return list
})

const openLightbox = (index: number) => {
  lightboxIndex.value = index
  isLightboxOpen.value = true
}

const prevImage = () => {
  if (allImages.value.length > 1) {
    activeImageIndex.value = (activeImageIndex.value - 1 + allImages.value.length) % allImages.value.length
  }
}

const nextImage = () => {
  if (allImages.value.length > 1) {
    activeImageIndex.value = (activeImageIndex.value + 1) % allImages.value.length
  }
}

const loadReadme = async () => {
  if (!props.app?.readme_url) {
    readmeHtml.value = ''
    return
  }

  const cached = getCachedReadmeHtml(props.app.readme_url)
  if (cached !== null) {
    readmeHtml.value = cached
    loadingReadme.value = false
    return
  }

  loadingReadme.value = true
  try {
    readmeHtml.value = await fetchReadmeHtml(props.app.readme_url)
  } catch {
    readmeHtml.value = ''
  } finally {
    loadingReadme.value = false
  }
}

watch(
  () => props.app?.id,
  () => {
    activeImageIndex.value = 0
    showAllPermissions.value = false
    loadReadme()
  }
)

onMounted(() => {
  if (props.app && !readmeHtml.value) loadReadme()
})

const isInstalled = computed(() => Boolean(props.installedInfo))
const hasUpdate = computed(() => {
  if (!props.installedInfo || !props.app) return false
  return props.installedInfo.version !== props.app.version
})

const hasWebUi = computed(() => {
  const ui = props.app?.manifest?.ui
  if (!ui) return false
  if (ui.app_switcher === false) return false
  return true
})

const appTypeLabel = computed(() => {
  const ui = props.app?.manifest?.ui
  if (!ui) return 'Background service'
  if (ui.app_switcher === false) return 'File editor'
  return 'Web application'
})

const latestReleaseDate = computed(() => {
  const rel = props.app?.released_at || props.app?.versions?.[0]?.released_at
  if (!rel) return null
  try {
    return new Date(rel).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    })
  } catch {
    return null
  }
})

const architecturesLabel = computed(() => {
  const archs = props.app?.manifest?.runtime?.architectures
  if (Array.isArray(archs) && archs.length > 0) {
    return archs.join(', ')
  }
  return null
})

const resourcesLabel = computed(() => {
  const res = props.app?.manifest?.runtime?.resources
  if (!res) return null
  const parts: string[] = []
  if (res.memory) parts.push(res.memory)
  if (res.cpu) parts.push(`${res.cpu} CPU`)
  return parts.length > 0 ? parts.join(' · ') : null
})

const storageLabel = computed(() => {
  if (props.app?.manifest?.runtime?.database === true) return 'PostgreSQL'
  return null
})

const currentHostVersion = computed(() => props.hostVersion || props.hostApiVersion || null)
const fynncloudRange = computed(() => props.app?.manifest?.compatibility?.fynncloud || null)

const isCompatible = computed<boolean | null>(() => {
  if (!props.isEmbedded || !currentHostVersion.value) return null
  return checkCompatible(fynncloudRange.value, currentHostVersion.value)
})

const fileActions = computed(() => props.app?.manifest?.hooks?.file_actions || [])
const newFileHooks = computed(() => props.app?.manifest?.hooks?.new_file || [])
const searchHook = computed(() => getSearchHook(props.app?.manifest))
const aiTools = computed(() => getAiTools(props.app?.manifest))
const hasAiTools = computed(() => Boolean(aiTools.value && aiTools.value.tools.length > 0))
const publicPagesEnabled = computed(() => hasPublicPages(props.app?.manifest))
const nativeConfig = computed(() => getNativeConfig(props.app?.manifest))
const webhooksConfig = computed(() => getWebhooksConfig(props.app?.manifest))
const heroBadges = computed(() => getHighlightCapabilityBadges(props.app?.manifest))

const catalogAppMap = computed(() => {
  const map = new Map<string, CatalogApp>()
  for (const item of props.catalogApps || []) {
    map.set(item.id, item)
  }
  return map
})

const companionApps = computed(() => {
  const list = props.app?.manifest?.integrations
  return Array.isArray(list) ? list : []
})
const publicPaths = computed<string[]>(() => {
  const list = props.app?.manifest?.gateway?.public_paths
  return Array.isArray(list) ? list.filter((p: unknown): p is string => typeof p === 'string' && p.length > 0) : []
})

const aiToolsSummary = computed(() => {
  const ai = aiTools.value
  if (!ai) return ''
  const total = ai.tools.length
  const parts: string[] = []
  if (ai.readCount > 0) parts.push(`${ai.readCount} read`)
  if (ai.writeCount > 0) parts.push(`${ai.writeCount} write`)
  const countLabel = `${total} ${total === 1 ? 'tool' : 'tools'}`
  return parts.length > 1 ? `${countLabel} · ${parts.join(', ')}` : countLabel
})

const describeFileAction = (action: { role?: string; mode?: string; destination?: string }): string => {
  if (action.role === 'open' && action.mode === 'modal') {
    return 'Overlay file editor'
  }
  if (action.role === 'open') {
    return 'Opens files from Files'
  }
  if (action.mode === 'background' && action.destination === 'folder') {
    return 'Background action · Destination folder'
  }
  if (action.mode === 'background') {
    return 'Background file action'
  }
  return 'File context menu action'
}

const formatExtensionsMeta = (extensions?: string[]): string | undefined => {
  if (!Array.isArray(extensions) || extensions.length === 0) return undefined
  if (extensions.includes('*')) return 'All files'
  const formatted = extensions.map((ext) => `.${ext}`)
  if (formatted.length <= 2) return formatted.join(', ')
  return `${formatted[0]} +${formatted.length - 1}`
}

const formatAppId = (id: string): string => {
  return id
    .split('-')
    .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
    .join(' ')
}

const handleAppLinkClick = (e: MouseEvent, targetAppId: string) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
    return
  }
  e.preventDefault()
  emit('selectApp', targetAppId)
}

interface IntegrationItem {
  key: string
  icon: string
  title: string
  description: string
  meta?: string
  metaMono?: boolean
  metaTitle?: string
  targetAppId?: string
}

const integrationItems = computed<IntegrationItem[]>(() => {
  const items: IntegrationItem[] = []

  if (searchHook.value) {
    const label = searchHook.value.label || props.app.name
    items.push({
      key: 'unified-search',
      icon: 'heroicons:magnifying-glass-20-solid',
      title: 'Unified Search',
      description: `Global search for ${label}`,
      meta: '⌘K',
      metaMono: true
    })
  }

  for (const action of fileActions.value) {
    const exts = Array.isArray(action.extensions) ? action.extensions : []
    items.push({
      key: `fa-${action.id}`,
      icon: 'heroicons:document-text-20-solid',
      title: action.label,
      description: describeFileAction(action),
      meta: formatExtensionsMeta(exts),
      metaMono: !exts.includes('*'),
      metaTitle: exts.length > 2 ? exts.map((e: string) => `.${e}`).join(', ') : undefined
    })
  }

  for (const nf of newFileHooks.value) {
    items.push({
      key: `nf-${nf.id}`,
      icon: 'heroicons:document-plus-20-solid',
      title: `New ${nf.label}`,
      description: 'Adds shortcut to the "New" menu',
      meta: nf.extension ? `.${nf.extension}` : undefined,
      metaMono: true
    })
  }

  for (const comp of companionApps.value) {
    const knownApp = catalogAppMap.value.get(comp.app)
    items.push({
      key: `comp-${comp.app}`,
      icon: 'heroicons:link-20-solid',
      title: `Connects with ${knownApp?.name || formatAppId(comp.app)}`,
      description: `${comp.access === 'write' ? 'Read & write' : 'Read-only'} integration`,
      meta: comp.optional === false ? 'Required' : 'Optional',
      metaTitle: comp.version || undefined,
      targetAppId: knownApp ? knownApp.id : undefined
    })
  }

  if (publicPagesEnabled.value) {
    items.push({
      key: 'public-pages',
      icon: 'heroicons:globe-alt-20-solid',
      title: 'Public pages',
      description: 'Guest-accessible shared pages',
      meta: `/p/${props.app.id}/*`,
      metaMono: true
    })
  } else if (publicPaths.value.length > 0) {
    items.push({
      key: 'gateway-paths',
      icon: 'heroicons:arrows-right-left-20-solid',
      title: 'Public gateway',
      description: 'Exposes app-authenticated routes',
      meta: publicPaths.value.length === 1 ? publicPaths.value[0] : `${publicPaths.value.length} paths`,
      metaMono: publicPaths.value.length === 1,
      metaTitle: publicPaths.value.join(', ')
    })
  }

  if (nativeConfig.value) {
    const hasOAuth = nativeConfig.value.redirectUris.length > 0
    const hasPush = nativeConfig.value.pushGateways.length > 0
    if (hasOAuth || hasPush) {
      const desc =
        hasOAuth && hasPush
          ? 'OAuth sign-in & push notifications'
          : hasOAuth
            ? 'OAuth 2.0 PKCE sign-in'
            : 'Zero-knowledge push relay'
      const meta = hasOAuth && hasPush ? 'OAuth · Push' : hasOAuth ? 'OAuth' : 'Push'
      items.push({
        key: 'native-companion',
        icon: 'heroicons:device-phone-mobile-20-solid',
        title: 'Companion apps',
        description: desc,
        meta,
        metaTitle: [...nativeConfig.value.redirectUris, ...nativeConfig.value.pushGateways].join(', ')
      })
    }
  }

  if (webhooksConfig.value) {
    const count = webhooksConfig.value.events.length
    items.push({
      key: 'webhooks',
      icon: 'heroicons:bolt-20-solid',
      title: 'Event webhooks',
      description: describeWebhookEvents(webhooksConfig.value.events),
      meta: `${count} ${count === 1 ? 'event' : 'events'}`,
      metaTitle: webhooksConfig.value.events.join(', ')
    })
  }

  return items
})

const hasIntegrationDetails = computed(() => integrationItems.value.length > 0)
const hasCapabilityDetails = computed(() => hasIntegrationDetails.value || hasAiTools.value)

const stripLocalDevSection = (html: string): string => {
  if (!html) return ''
  if (typeof DOMParser === 'undefined') {
    return html.replace(/<h2[^>]*>\s*Local [Dd]evelopment\s*<\/h2>[\s\S]*?(?=<h2\b|$)/gi, '').trim()
  }
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const headings = Array.from(doc.body.querySelectorAll('h2'))
  for (const h2 of headings) {
    if (/^local development$/i.test((h2.textContent || '').trim())) {
      let cursor: ChildNode | null = h2.nextSibling
      h2.remove()
      while (cursor) {
        const nextNode = cursor.nextSibling
        if (cursor.nodeType === Node.ELEMENT_NODE && (cursor as Element).tagName === 'H2') {
          break
        }
        cursor.parentNode?.removeChild(cursor)
        cursor = nextNode
      }
    }
  }
  return doc.body.innerHTML.trim()
}

const processedReadmeHtml = computed(() => {
  if (!readmeHtml.value) return ''
  if (props.app?.category?.toLowerCase() === 'developer') return readmeHtml.value
  return stripLocalDevSection(readmeHtml.value)
})

watch(
  [readmeContainerRef, processedReadmeHtml],
  async ([el, html]) => {
    if (!el) return
    const gen = ++readmeRenderGen
    if (!html) {
      el.replaceChildren()
      return
    }
    await safeSetMarkdownHtml(el, html, () => gen !== readmeRenderGen || el !== readmeContainerRef.value)
  },
  { immediate: true, flush: 'post' }
)

const hasMeaningfulReadme = computed<boolean>(() => {
  const html = processedReadmeHtml.value
  if (!html) return false
  const plainText = html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!plainText) return false

  const hasStructure = /<(h[1-4]|ul|ol|pre|code|table|blockquote)\b/i.test(html)
  if (hasCapabilityDetails.value && !hasStructure && plainText.length < 180) {
    return false
  }
  return true
})

const primaryInfoRows = computed(() => {
  const rows: {
    label: string
    value: string
    mono?: boolean
    capitalize?: boolean
    action?: 'category' | 'anchor'
    href?: string
    status?: 'compatible' | 'incompatible' | null
  }[] = [
    { label: 'Version', value: `v${props.app.version}`, mono: true },
    { label: 'Category', value: props.app.category || 'general', capitalize: true, action: 'category' },
    { label: 'Type', value: appTypeLabel.value }
  ]
  if (aiTools.value) {
    const count = aiTools.value.tools.length
    rows.push({
      label: 'Ask AI',
      value: `${count} ${count === 1 ? 'tool' : 'tools'}`,
      action: 'anchor',
      href: '#ask-ai-tools'
    })
  }
  if (latestReleaseDate.value) {
    rows.push({ label: 'Released', value: latestReleaseDate.value })
  }
  if (fynncloudRange.value) {
    rows.push({
      label: 'FynnCloud',
      value: fynncloudRange.value,
      mono: true,
      status:
        isCompatible.value === true
          ? 'compatible'
          : isCompatible.value === false
            ? 'incompatible'
            : null
    })
  }
  return rows
})

const technicalRows = computed(() => {
  const rows: { label: string; value: string; mono?: boolean }[] = []
  if (architecturesLabel.value) {
    rows.push({ label: 'Architectures', value: architecturesLabel.value, mono: true })
  }
  if (resourcesLabel.value) {
    rows.push({ label: 'Resources', value: resourcesLabel.value, mono: true })
  }
  if (storageLabel.value) {
    rows.push({ label: 'Data', value: storageLabel.value })
  }
  return rows
})

const technicalEndpoints = computed(() => {
  const rows: { label: string; method?: string; path: string }[] = []
  if (aiTools.value) {
    rows.push({ label: 'AI tools', method: 'POST', path: aiTools.value.endpoint })
  }
  if (searchHook.value) {
    rows.push({ label: 'Unified search', method: 'GET', path: searchHook.value.endpoint })
  }
  if (webhooksConfig.value) {
    rows.push({ label: 'Webhooks', method: 'POST', path: webhooksConfig.value.endpoint })
  }
  if (publicPagesEnabled.value) {
    rows.push({ label: 'Public pages', path: `/p/${props.app.id}/*` })
  }
  if (publicPaths.value.length > 0) {
    rows.push({ label: 'Public gateway', path: publicPaths.value.join(', ') })
  }
  if (nativeConfig.value?.redirectUris.length) {
    rows.push({ label: 'OAuth redirect', path: nativeConfig.value.redirectUris.join(', ') })
  }
  if (nativeConfig.value?.pushGateways.length) {
    rows.push({ label: 'Push relay', path: nativeConfig.value.pushGateways.join(', ') })
  }
  return rows
})

const permissionDescriptions: Record<string, { label: string; detail: string }> = {
  'files:all:read': {
    label: 'Read all files',
    detail: 'Browse and read files across your FynnCloud storage'
  },
  'files:all:write': {
    label: 'Modify all files',
    detail: 'Create, update, and write files in your FynnCloud storage'
  },
  'files:selected:read': {
    label: 'Read selected files',
    detail: 'Read only the specific files you open with this app'
  },
  'files:selected:write': {
    label: 'Modify selected files',
    detail: 'Save changes back to files you open or create with this app'
  },
  'files:attachments': {
    label: 'App attachments',
    detail: 'Upload, view, and delete hidden attachments managed by this app'
  },
  'files:grants': {
    label: 'Context file sharing',
    detail: 'Share files with rooms or groups managed by this app'
  },
  'storage:app': {
    label: 'App storage',
    detail: 'Store and manage shared app-owned assets in isolated app storage'
  },
  'user:read': {
    label: 'User profile',
    detail: 'Read your display name, username, and basic profile info'
  },
  'presence:write': {
    label: 'Availability & status',
    detail: 'Update your online availability mode and custom status message'
  },
  'groups:read': {
    label: 'Group memberships',
    detail: 'Read groups and their members in FynnCloud'
  },
  'users:events': {
    label: 'User & group events',
    detail: 'Receive updates when users or groups change in FynnCloud'
  },
  'notifications:send': {
    label: 'Notifications',
    detail: 'Display status notifications and alerts in FynnCloud'
  },
  'realtime:push': {
    label: 'Real-time updates',
    detail: 'Push live updates and status events to open app views'
  },
  'media:capture': {
    label: 'Camera, microphone & screen',
    detail: 'Request audio, video, or screen capture when you join a call'
  },
  'rtc:rooms': {
    label: 'Real-time call rooms',
    detail: 'Create and manage isolated audio/video call rooms'
  }
}

const formattedPermissions = computed(() => {
  const perms: string[] = props.app?.manifest?.permissions || props.app?.permissions || []
  return perms.map((scope) => {
    const info = permissionDescriptions[scope]
    return {
      scope,
      label: info?.label || scope,
      detail: info?.detail || 'Requested capability scope'
    }
  })
})

const visiblePermissions = computed(() => {
  if (showAllPermissions.value) return formattedPermissions.value
  return formattedPermissions.value.slice(0, 4)
})

const containerImage = computed(() => props.app?.manifest?.runtime?.image || props.app?.image || null)

const parsedImage = computed(() => {
  const raw = containerImage.value
  if (!raw) return null
  const atIndex = raw.indexOf('@')
  if (atIndex === -1) {
    return { reference: raw, digest: null as string | null, shortDigest: null as string | null }
  }
  const reference = raw.slice(0, atIndex)
  const digest = raw.slice(atIndex + 1)
  let shortDigest = digest
  if (digest.startsWith('sha256:') && digest.length > 24) {
    const hex = digest.slice(7)
    shortDigest = `sha256:${hex.slice(0, 12)}…${hex.slice(-8)}`
  }
  return { reference, digest, shortDigest }
})

const hasTechnicalDetails = computed(() => {
  return (
    technicalRows.value.length > 0 ||
    technicalEndpoints.value.length > 0 ||
    Boolean(parsedImage.value) ||
    formattedPermissions.value.length > 0
  )
})

const copyState = ref<'idle' | 'copied' | 'failed'>('idle')
const copyStatusText = ref('')
let copyTimer: ReturnType<typeof setTimeout> | null = null
let lastAnnouncedCopyMessage = ''

const legacyCopy = (text: string): boolean => {
  const field = Object.assign(document.createElement('textarea'), { value: text })
  field.setAttribute('readonly', '')
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0'
  document.body.append(field)
  field.select()
  try {
    return document.execCommand('copy')
  } finally {
    field.remove()
  }
}

const reportCopy = (ok: boolean) => {
  if (copyTimer) clearTimeout(copyTimer)
  copyState.value = ok ? 'copied' : 'failed'
  let message = ok ? 'Copied' : 'Copy failed'
  if (message === lastAnnouncedCopyMessage) {
    message += '\u00A0'
  }
  lastAnnouncedCopyMessage = message
  copyStatusText.value = ''
  requestAnimationFrame(() => {
    copyStatusText.value = message
  })
  copyTimer = setTimeout(() => {
    copyState.value = 'idle'
    copyStatusText.value = ''
    copyTimer = null
  }, 2000)
}

const copyImage = async () => {
  const text = containerImage.value
  if (!text) return
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
    } else if (!legacyCopy(text)) {
      throw new Error('Copy failed')
    }
    reportCopy(true)
  } catch {
    try {
      if (legacyCopy(text)) {
        reportCopy(true)
      } else {
        reportCopy(false)
      }
    } catch {
      reportCopy(false)
    }
  }
}

onUnmounted(() => {
  if (copyTimer) clearTimeout(copyTimer)
})
</script>

<template>
  <div class="space-y-6">
    <!-- Compact Top Navigation + Atmospheric Hero Showcase -->
    <div class="space-y-3">
      <nav aria-label="Breadcrumb" class="flex items-center gap-1 text-xs text-gray-500 dark:text-zinc-400">
        <button
          type="button"
          class="group inline-flex items-center gap-1 font-medium text-gray-600 hover:text-gray-900 dark:text-zinc-400 dark:hover:text-zinc-100 px-1.5 py-0.5 -ml-1.5 rounded-md hover:bg-gray-200/60 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
          @click="$emit('back')"
        >
          <AppIcon name="heroicons:arrow-left-20-solid" size="w-3.5 h-3.5" class="transition-transform duration-150 group-hover:-translate-x-0.5" />
          <span>Apps</span>
        </button>
        <AppIcon name="heroicons:chevron-right-20-solid" size="w-3.5 h-3.5" class="text-gray-300 dark:text-zinc-700" />
        <button
          type="button"
          class="capitalize hover:text-gray-900 dark:hover:text-zinc-100 px-1.5 py-0.5 rounded-md hover:bg-gray-200/60 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
          @click="$emit('selectCategory', app.category)"
        >
          {{ app.category }}
        </button>
        <AppIcon name="heroicons:chevron-right-20-solid" size="w-3.5 h-3.5" class="text-gray-300 dark:text-zinc-700" />
        <span class="text-gray-900 dark:text-zinc-200 font-medium truncate px-1">{{ app.name }}</span>
      </nav>

      <!-- Atmospheric Hero Showcase Stage -->
      <section
        class="relative overflow-clip rounded-2xl px-5 py-5 sm:px-7 sm:py-6
               border border-gray-200/90 dark:border-zinc-800/90
               bg-linear-to-br bg-origin-border from-white via-white to-primary-50/70
               dark:from-zinc-900/95 dark:via-zinc-900/90 dark:to-primary-950/35
               shadow-[inset_0_1px_2px_rgba(255,255,255,0.7),0_4px_16px_-4px_rgba(0,0,0,0.06)]
               dark:shadow-[inset_0_1px_2px_rgba(255,255,255,0.05),0_18px_40px_-14px_rgba(0,0,0,0.6)]"
      >
        <div
          class="pointer-events-none absolute inset-0 hero-spotlight-glow"
          aria-hidden="true"
        />
        <div
          class="pointer-events-none absolute inset-x-10 top-0 h-px bg-linear-to-r from-transparent via-primary-500/20 to-transparent dark:via-white/12"
          aria-hidden="true"
        />
        <div
          class="pointer-events-none select-none absolute -right-6 -bottom-10 text-primary-600/[0.05] dark:text-primary-400/[0.06] -rotate-12"
          aria-hidden="true"
        >
          <AppVectorIcon :icon-url="app.icon_url" :app-id="app.id" size="w-44 h-44" />
        </div>

        <div class="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div class="flex items-start sm:items-center gap-4 sm:gap-5 min-w-0">
            <!-- 3D Specular App Icon Tile -->
            <div
              class="w-16 h-16 sm:w-18 sm:h-18 rounded-2xl shrink-0 flex items-center justify-center
                     bg-linear-to-b bg-origin-border from-white to-primary-200/85 dark:from-neutral-800 dark:to-primary-950
                     border-[0.5px] border-primary-200/70 dark:border-white/[0.06]
                     shadow-[inset_0_2px_3px_rgba(255,255,255,0.9),0_8px_20px_-4px_rgba(0,0,0,0.12)]
                     dark:shadow-[inset_0_1px_2px_rgba(255,255,255,0.15),0_10px_24px_-4px_rgba(0,0,0,0.55)]
                     text-primary-600 dark:text-white"
            >
              <AppVectorIcon :icon-url="app.icon_url" :app-id="app.id" size="w-8 h-8 sm:w-9 sm:h-9" />
            </div>

            <div class="min-w-0">
              <h1 class="text-2xl sm:text-3xl font-light tracking-tight text-gray-900 dark:text-white leading-tight">
                {{ app.name }}
              </h1>
              <p class="mt-0.5 text-xs text-gray-400 dark:text-neutral-400">
                by {{ app.author || 'FynnCloud' }}
              </p>
              <p class="mt-2 text-xs sm:text-sm text-gray-600 dark:text-neutral-300 max-w-2xl leading-relaxed">
                {{ app.description }}
              </p>
              <div v-if="heroBadges.length > 0" class="mt-3 flex flex-wrap items-center gap-1.5">
                <a
                  v-for="badge in heroBadges"
                  :key="badge.key"
                  :href="badge.anchor || '#works-with-fynncloud'"
                  class="inline-flex items-center gap-1.5 min-h-6 px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary-500 focus-visible:outline-offset-2"
                  :class="
                    badge.highlight
                      ? 'bg-primary-500/10 text-primary-700 hover:bg-primary-500/15 ring-1 ring-inset ring-primary-500/20 dark:bg-primary-400/15 dark:text-primary-300 dark:hover:bg-primary-400/20 dark:ring-primary-400/25'
                      : 'bg-white/80 text-gray-600 hover:text-gray-900 hover:bg-white ring-1 ring-inset ring-gray-200/90 dark:bg-white/[0.06] dark:text-zinc-300 dark:hover:text-white dark:hover:bg-white/[0.1] dark:ring-white/[0.08]'
                  "
                >
                  <AppIcon :name="badge.icon" size="w-3.5 h-3.5" />
                  <span>{{ badge.label }}</span>
                </a>
              </div>
            </div>
          </div>

          <!-- Primary Action Area (embedded host only) -->
          <div v-if="isEmbedded" class="relative z-10 flex flex-col sm:items-end gap-1.5 shrink-0">
            <div class="flex items-center gap-2.5 flex-wrap">
              <template v-if="isInstalled">
                <span class="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <AppIcon name="heroicons:check-20-solid" size="w-4 h-4" />
                  <span>Installed</span>
                </span>
                <AppButton
                  v-if="hasUpdate"
                  variant="primary"
                  size="md"
                  rounded="rounded-lg"
                  icon="heroicons:arrow-up-circle-20-solid"
                  :label="`Update to v${app.version}`"
                  :loading="isInstalling"
                  @click="$emit('install', app)"
                />
                <AppButton
                  v-else-if="hasWebUi"
                  variant="secondary"
                  size="md"
                  rounded="rounded-lg"
                  icon="heroicons:arrow-top-right-on-square-20-solid"
                  label="Open"
                  @click="$emit('open', app)"
                />
              </template>

              <AppButton
                v-else
                variant="primary"
                size="md"
                rounded="rounded-lg"
                icon="heroicons:arrow-down-tray-20-solid"
                label="Install"
                :loading="isInstalling"
                :disabled="isCompatible === false"
                @click="$emit('install', app)"
              />
            </div>

            <span
              v-if="isCompatible === false && !isInstalled"
              class="text-[11px] text-red-600 dark:text-red-400 sm:text-right"
            >
              Requires FynnCloud {{ fynncloudRange }} (current: v{{ currentHostVersion }})
            </span>
          </div>
        </div>
      </section>
    </div>

    <!-- Main 12-Column Grid: Open Editorial Left + Single Quiet Inspector Right -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
      <!-- Left Column: Cinema Stage + Editorial Docs + Bento Capabilities (8 of 12 columns) -->
      <div class="lg:col-span-8 space-y-7 min-w-0">
        <!-- Cinema Screenshot Gallery (only when screenshots exist) -->
        <section
          v-if="allImages.length > 0"
          class="rounded-2xl overflow-clip ring-1 ring-gray-200/90 dark:ring-white/[0.09] bg-linear-to-b from-gray-200/65 to-gray-100/40 dark:from-neutral-900 dark:to-neutral-950 shadow-sm dark:shadow-[0_16px_36px_-12px_rgba(0,0,0,0.6)]"
        >
          <div class="relative p-2.5 sm:p-3 select-none group">
            <div
              class="relative grid aspect-[16/10] w-full max-h-[560px] overflow-clip rounded-lg ring-1 ring-black/[0.08] dark:ring-white/[0.08] shadow-xs bg-gray-100 dark:bg-neutral-950 cursor-zoom-in"
              @click="openLightbox(activeImageIndex)"
            >
              <img
                v-for="(img, idx) in allImages"
                :key="img"
                :src="img"
                :alt="idx === activeImageIndex ? `${app.name} screenshot ${idx + 1}` : ''"
                :aria-hidden="idx !== activeImageIndex"
                :fetchpriority="idx === 0 ? 'high' : 'low'"
                decoding="async"
                :width="idx === 0 && app.hero_dimensions ? app.hero_dimensions.width : undefined"
                :height="idx === 0 && app.hero_dimensions ? app.hero_dimensions.height : undefined"
                class="col-start-1 row-start-1 w-full h-full object-contain block
                       transition-opacity motion-reduce:transition-none"
                :class="
                  idx === activeImageIndex
                    ? 'opacity-100 z-10 duration-250 ease-out delay-0'
                    : 'opacity-0 z-0 pointer-events-none duration-0 delay-250'
                "
              />
            </div>

            <button
              v-if="allImages.length > 1"
              type="button"
              aria-label="Previous screenshot"
              class="absolute left-5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg bg-black/55 hover:bg-black/75 backdrop-blur-md text-white flex items-center justify-center transition-opacity opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 cursor-pointer border border-white/15"
              @click.stop="prevImage"
            >
              <AppIcon name="heroicons:chevron-left-20-solid" size="w-4 h-4" />
            </button>

            <button
              v-if="allImages.length > 1"
              type="button"
              aria-label="Next screenshot"
              class="absolute right-5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg bg-black/55 hover:bg-black/75 backdrop-blur-md text-white flex items-center justify-center transition-opacity opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 cursor-pointer border border-white/15"
              @click.stop="nextImage"
            >
              <AppIcon name="heroicons:chevron-right-20-solid" size="w-4 h-4" />
            </button>

            <button
              type="button"
              aria-label="Expand screenshot"
              class="absolute bottom-5 right-5 w-8 h-8 rounded-lg bg-black/55 hover:bg-black/75 backdrop-blur-md text-white flex items-center justify-center transition-opacity opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 cursor-pointer border border-white/15"
              @click.stop="openLightbox(activeImageIndex)"
            >
              <AppIcon name="heroicons:arrows-pointing-out-20-solid" size="w-4 h-4" />
            </button>
          </div>

          <!-- Filmstrip Thumbnails (uncropped) -->
          <div
            v-if="allImages.length > 1"
            class="px-3 py-2.5 border-t border-gray-200/70 dark:border-white/[0.06] bg-white/40 dark:bg-black/25 flex items-center justify-between gap-3"
          >
            <div class="flex items-center gap-2 overflow-x-auto scrollbar-hide py-0.5 px-0.5">
              <button
                v-for="(img, idx) in allImages"
                :key="img"
                type="button"
                class="relative h-12 aspect-[16/9] shrink-0 rounded-md overflow-clip transition-all duration-150 cursor-pointer bg-neutral-950"
                :class="
                  activeImageIndex === idx
                    ? 'ring-2 ring-primary-500 dark:ring-primary-400 opacity-100'
                    : 'ring-1 ring-gray-300/80 dark:ring-white/10 opacity-55 hover:opacity-90'
                "
                :aria-label="`Show screenshot ${idx + 1}`"
                @click="activeImageIndex = idx"
              >
                <img :src="img" :alt="`${app.name} thumbnail ${idx + 1}`" class="w-full h-full object-contain block" loading="lazy" />
              </button>
            </div>
            <span class="text-[11px] font-mono tabular-nums text-gray-500 dark:text-zinc-400 shrink-0">
              {{ activeImageIndex + 1 }} / {{ allImages.length }}
            </span>
          </div>
        </section>

        <!-- Open Editorial Documentation -->
        <section v-if="loadingReadme || hasMeaningfulReadme || !hasCapabilityDetails" class="space-y-4">
          <Transition name="fade-quick" mode="out-in">
            <div
              v-if="loadingReadme"
              key="loading"
              class="py-8 flex items-center justify-center text-gray-400 dark:text-zinc-500 gap-2 text-xs"
            >
              <AppIcon name="heroicons:arrow-path-20-solid" size="w-4 h-4 animate-spin" />
              <span>Loading documentation...</span>
            </div>

            <div
              v-else-if="hasMeaningfulReadme"
              ref="readmeContainerRef"
              key="html"
              class="markdown-prose detail-prose"
            />

            <p
              v-else
              key="fallback"
              class="text-sm text-gray-600 dark:text-zinc-300 leading-relaxed"
            >
              {{ app.description }}
            </p>
          </Transition>
        </section>

        <!-- Ask AI Tools (compact unified 2-column grid) -->
        <section
          v-if="aiTools"
          id="ask-ai-tools"
          aria-labelledby="ai-tools-heading"
          class="space-y-2.5 scroll-mt-20"
        >
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <div class="flex items-center gap-1.5">
              <AppIcon name="heroicons:sparkles-20-solid" size="w-4 h-4" class="text-primary-600 dark:text-primary-400" />
              <h2 id="ai-tools-heading" class="text-base font-normal tracking-tight text-gray-900 dark:text-zinc-100">
                Ask AI tools
              </h2>
            </div>
            <span class="text-xs text-gray-500 dark:text-zinc-400 tabular-nums">
              {{ aiToolsSummary }}
            </span>
          </div>

          <ul
            role="list"
            class="detail-grid-2 rounded-2xl overflow-clip border border-gray-200/85 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/70 shadow-2xs"
          >
            <li
              v-for="tool in aiTools.tools"
              :key="tool.name"
              class="px-3.5 py-3 flex flex-col gap-1 min-w-0"
            >
              <div class="flex items-center justify-between gap-2 min-w-0">
                <div class="flex items-center gap-2 min-w-0">
                  <AppIcon
                    :name="tool.sideEffect === 'write' ? 'heroicons:pencil-square-20-solid' : 'heroicons:eye-20-solid'"
                    size="w-3.5 h-3.5"
                    :class="tool.sideEffect === 'write' ? 'text-amber-500 dark:text-amber-400' : 'text-gray-400 dark:text-zinc-500'"
                  />
                  <span class="text-[13px] font-medium text-gray-900 dark:text-zinc-100 truncate">
                    {{ tool.title }}
                  </span>
                </div>

                <span
                  class="text-[11px] shrink-0 whitespace-nowrap"
                  :class="
                    tool.sideEffect === 'write'
                      ? 'text-amber-600/90 dark:text-amber-400/90'
                      : 'text-gray-400 dark:text-zinc-500'
                  "
                >
                  {{ tool.sideEffect === 'write' ? (tool.requiresConfirmation ? 'Write · Approval' : 'Write') : 'Read' }}
                </span>
              </div>

              <p
                class="text-xs text-gray-500 dark:text-zinc-400 leading-snug line-clamp-2 pl-5.5"
                :title="tool.description"
              >
                {{ tool.description }}
              </p>

              <details
                v-if="tool.params.length > 0"
                :key="`${app.id}-${tool.name}`"
                class="tool-params-details pl-5.5 pt-0.5"
              >
                <summary
                  class="tool-params-summary min-h-5 text-[11px] text-gray-400 hover:text-gray-800 dark:text-zinc-500 dark:hover:text-zinc-200 transition-colors select-none rounded focus-visible:outline-2 focus-visible:outline-primary-500 focus-visible:outline-offset-2"
                >
                  <span>
                    {{ tool.params.length }} {{ tool.params.length === 1 ? 'param' : 'params' }}<template v-if="tool.requiredCount > 0"> · {{ tool.requiredCount }} required</template>
                  </span>
                </summary>

                <div class="mt-2 space-y-1.5">
                  <code class="block text-[10.5px] font-mono text-gray-400 dark:text-zinc-500">
                    {{ tool.name }}
                  </code>
                  <dl
                    class="rounded-xl border border-gray-200/75 dark:border-white/[0.06] bg-gray-50/80 dark:bg-zinc-950/60 divide-y divide-gray-200/60 dark:divide-white/[0.05]"
                  >
                    <div
                      v-for="param in tool.params"
                      :key="param.name"
                      class="px-2.5 py-2 space-y-0.5"
                    >
                      <dt class="flex flex-wrap items-baseline gap-1.5">
                        <code class="text-[11px] font-mono font-medium text-gray-900 dark:text-zinc-100">
                          {{ param.name }}
                        </code>
                        <span class="text-[10px] font-mono text-gray-400 dark:text-zinc-500">
                          {{ param.typeLabel }}
                        </span>
                        <span
                          v-if="param.required"
                          class="text-[10px] font-medium text-amber-600 dark:text-amber-400"
                        >
                          required
                        </span>
                      </dt>
                      <dd class="space-y-1">
                        <p v-if="param.description" class="text-[11px] text-gray-500 dark:text-zinc-400 leading-snug">
                          {{ param.description }}
                        </p>
                        <div v-if="param.enumValues.length > 0" class="flex flex-wrap items-center gap-1">
                          <span class="text-[10px] text-gray-400 dark:text-zinc-500">Values:</span>
                          <code
                            v-for="val in param.enumValues"
                            :key="val"
                            class="text-[10px] font-mono text-gray-600 dark:text-zinc-300"
                          >
                            {{ val }}
                          </code>
                        </div>
                      </dd>
                    </div>
                  </dl>
                </div>
              </details>
            </li>
          </ul>
        </section>

        <!-- Works with FynnCloud (matching compact 2-column grid) -->
        <section
          v-if="hasIntegrationDetails"
          id="works-with-fynncloud"
          class="space-y-2.5 scroll-mt-20"
        >
          <h2 class="text-base font-normal tracking-tight text-gray-900 dark:text-zinc-100">
            Works with FynnCloud
          </h2>

          <ul
            role="list"
            class="detail-grid-2 rounded-2xl overflow-clip border border-gray-200/85 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/70 shadow-2xs"
          >
            <li
              v-for="item in integrationItems"
              :key="item.key"
              class="px-3.5 py-3 flex flex-col gap-1 min-w-0"
            >
              <div class="flex items-center justify-between gap-2 min-w-0">
                <div class="flex items-center gap-2 min-w-0">
                  <AppIcon :name="item.icon" size="w-3.5 h-3.5" class="text-gray-400 dark:text-zinc-500" />
                  <div class="text-[13px] font-medium text-gray-900 dark:text-zinc-100 truncate">
                    <a
                      v-if="item.targetAppId"
                      :href="`/app/${item.targetAppId}`"
                      class="inline-flex items-center gap-0.5 hover:text-primary-600 dark:hover:text-primary-400 transition-colors focus-visible:outline-2 focus-visible:outline-primary-500 focus-visible:outline-offset-2 rounded"
                      @click="handleAppLinkClick($event, item.targetAppId)"
                    >
                      <span class="truncate">{{ item.title }}</span>
                      <AppIcon name="heroicons:chevron-right-20-solid" size="w-3.5 h-3.5" class="text-gray-400 dark:text-zinc-500" />
                    </a>
                    <template v-else>{{ item.title }}</template>
                  </div>
                </div>

                <span
                  v-if="item.meta"
                  :title="item.metaTitle"
                  class="text-[11px] text-gray-400 dark:text-zinc-500 shrink-0 truncate max-w-[42%]"
                  :class="item.metaMono ? 'font-mono' : ''"
                >
                  {{ item.meta }}
                </span>
              </div>

              <p class="text-xs text-gray-500 dark:text-zinc-400 leading-snug pl-5.5">
                {{ item.description }}
              </p>
            </li>
          </ul>
        </section>
      </div>

      <!-- Right Column: Single Quiet Translucent Inspector (4 of 12 columns) -->
      <aside
        class="lg:col-span-4 min-w-0 rounded-2xl overflow-clip
               border border-gray-200/85 dark:border-zinc-800/90
               bg-white dark:bg-zinc-900/70
               shadow-2xs"
      >
        <!-- Compact Store Facts -->
        <dl class="p-4 space-y-2.5 text-xs">
          <div
            v-for="row in primaryInfoRows"
            :key="row.label"
            class="flex items-center justify-between gap-4"
          >
            <dt class="text-gray-500 dark:text-zinc-400">
              {{ row.label }}
            </dt>
            <dd
              class="inline-flex items-center gap-1.5 font-medium text-right"
              :class="[
                row.mono ? 'font-mono tabular-nums' : '',
                row.capitalize ? 'capitalize' : '',
                row.status === 'compatible'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : row.status === 'incompatible'
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-gray-900 dark:text-zinc-100'
              ]"
            >
              <span
                v-if="row.status"
                class="w-1.5 h-1.5 rounded-full shrink-0"
                :class="row.status === 'compatible' ? 'bg-emerald-500' : 'bg-red-500'"
              />
              <button
                v-if="row.action === 'category'"
                type="button"
                class="capitalize text-primary-600 dark:text-primary-400 hover:underline cursor-pointer"
                @click="$emit('selectCategory', app.category)"
              >
                {{ row.value }}
              </button>
              <a
                v-else-if="row.action === 'anchor' && row.href"
                :href="row.href"
                class="text-primary-600 dark:text-primary-400 hover:underline"
              >
                {{ row.value }}
              </a>
              <span v-else>{{ row.value }}</span>
            </dd>
          </div>
        </dl>

        <!-- Human-English Access & Privacy -->
        <div class="px-4 py-4 border-t border-gray-200/60 dark:border-white/[0.06]">
          <div class="text-xs font-medium text-gray-400 dark:text-zinc-500 mb-2.5">
            Access &amp; privacy
          </div>

          <template v-if="formattedPermissions.length > 0">
            <div class="space-y-2.5">
              <div
                v-for="perm in visiblePermissions"
                :key="perm.scope"
                class="space-y-0.5"
              >
                <div class="text-xs font-medium text-gray-800 dark:text-zinc-200" :title="perm.scope">
                  {{ perm.label }}
                </div>
                <p class="text-[11px] text-gray-500 dark:text-zinc-400 leading-snug">
                  {{ perm.detail }}
                </p>
              </div>
            </div>

            <button
              v-if="formattedPermissions.length > 4"
              type="button"
              class="mt-2.5 text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline cursor-pointer"
              @click="showAllPermissions = !showAllPermissions"
            >
              {{ showAllPermissions ? 'Show fewer' : `Show all ${formattedPermissions.length} permissions` }}
            </button>
          </template>

          <p v-else class="text-xs text-gray-500 dark:text-zinc-400 leading-relaxed">
            Runs in an isolated sandbox with no host permissions.
          </p>
        </div>

        <!-- On-Demand Technical Details Disclosure -->
        <details
          v-if="hasTechnicalDetails"
          class="tech-details border-t border-gray-200/60 dark:border-white/[0.06]"
        >
          <summary
            class="tech-summary px-4 py-3 text-xs font-medium text-gray-500 hover:text-gray-900 dark:text-zinc-400 dark:hover:text-zinc-200 transition-colors select-none"
          >
            Technical details
          </summary>

          <div class="px-4 pb-4 pt-1 space-y-3.5 text-xs">
            <dl v-if="technicalRows.length > 0" class="space-y-2">
              <div
                v-for="row in technicalRows"
                :key="row.label"
                class="flex items-center justify-between gap-4"
              >
                <dt class="text-gray-500 dark:text-zinc-400">
                  {{ row.label }}
                </dt>
                <dd
                  class="font-medium text-gray-800 dark:text-zinc-200 text-right"
                  :class="row.mono ? 'font-mono tabular-nums' : ''"
                >
                  {{ row.value }}
                </dd>
              </div>
            </dl>

            <div
              v-if="technicalEndpoints.length > 0"
              class="space-y-2"
              :class="technicalRows.length > 0 ? 'pt-2 border-t border-gray-200/50 dark:border-white/[0.05]' : ''"
            >
              <div class="text-gray-500 dark:text-zinc-400">
                Endpoints
              </div>
              <dl class="space-y-1.5">
                <div
                  v-for="ep in technicalEndpoints"
                  :key="ep.label"
                  class="flex items-baseline justify-between gap-3"
                >
                  <dt class="text-gray-500 dark:text-zinc-400 shrink-0">
                    {{ ep.label }}
                  </dt>
                  <dd class="min-w-0 text-right">
                    <code class="text-[11px] font-mono text-gray-700 dark:text-zinc-300 break-all">
                      <span v-if="ep.method" class="text-gray-400 dark:text-zinc-500 mr-1">{{ ep.method }}</span>{{ ep.path }}
                    </code>
                  </dd>
                </div>
              </dl>
            </div>

            <div
              v-if="parsedImage"
              class="space-y-1.5"
              :class="technicalRows.length > 0 || technicalEndpoints.length > 0 ? 'pt-2 border-t border-gray-200/50 dark:border-white/[0.05]' : ''"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="text-gray-500 dark:text-zinc-400">Container image</span>
                <div class="flex items-center shrink-0">
                  <button
                    type="button"
                    class="min-w-6 min-h-6 px-1.5 py-0.5 rounded-md text-xs font-medium transition-colors cursor-pointer"
                    :class="
                      copyState === 'copied'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : copyState === 'failed'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-gray-500 hover:text-gray-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-gray-100 dark:hover:bg-white/[0.06]'
                    "
                    @click="copyImage"
                  >
                    {{ copyState === 'copied' ? 'Copied' : copyState === 'failed' ? 'Copy failed' : 'Copy' }}
                  </button>
                  <span role="status" class="sr-only">{{ copyStatusText }}</span>
                </div>
              </div>
              <code class="block text-[11px] font-mono text-gray-700 dark:text-zinc-300 break-all leading-relaxed select-all">
                {{ parsedImage.reference }}
              </code>
              <code
                v-if="parsedImage.shortDigest"
                :title="parsedImage.digest || undefined"
                class="block text-[11px] font-mono text-gray-400 dark:text-zinc-500 truncate select-all"
              >
                {{ parsedImage.shortDigest }}
              </code>
            </div>

            <div v-if="formattedPermissions.length > 0" class="space-y-1.5 pt-2 border-t border-gray-200/50 dark:border-white/[0.05]">
              <div class="text-gray-500 dark:text-zinc-400">
                Permission scopes
              </div>
              <div class="flex flex-wrap gap-1.5">
                <code
                  v-for="perm in formattedPermissions"
                  :key="perm.scope"
                  class="px-1.5 py-0.5 rounded-md bg-gray-100/90 dark:bg-white/[0.06] text-[10px] font-mono text-gray-600 dark:text-zinc-300"
                >
                  {{ perm.scope }}
                </code>
              </div>
            </div>
          </div>
        </details>
      </aside>
    </div>

    <!-- Native Modal Lightbox -->
    <ScreenshotLightbox
      :is-open="isLightboxOpen"
      :images="allImages"
      :current-index="lightboxIndex"
      @update:current-index="lightboxIndex = $event"
      @close="isLightboxOpen = false"
    />
  </div>
</template>

<style scoped>
.detail-prose {
  font-size: 0.875rem;
  line-height: 1.7;
  color: var(--color-gray-600);
}

:global(.dark) .detail-prose {
  color: var(--color-zinc-300);
}

.detail-prose :deep(h2) {
  font-size: 1.125rem;
  font-weight: 400;
  letter-spacing: -0.015em;
  line-height: 1.4;
  color: var(--color-gray-900);
  margin-top: 1.75rem;
  margin-bottom: 0.75rem;
}

:global(.dark) .detail-prose :deep(h2) {
  color: var(--color-zinc-100);
}

.detail-prose :deep(h2:first-child) {
  margin-top: 0;
}

.detail-prose :deep(h3) {
  font-size: 0.9375rem;
  font-weight: 500;
  margin-top: 1.25rem;
  margin-bottom: 0.5rem;
}

.detail-prose :deep(strong) {
  font-weight: 500;
  color: var(--color-gray-900);
}

:global(.dark) .detail-prose :deep(strong) {
  color: #ffffff;
}

.detail-prose :deep(ul) {
  list-style: none;
  padding-left: 0;
  margin-top: 0.5rem;
  margin-bottom: 0.75rem;
  display: grid;
  gap: 0.5rem;
}

.detail-prose :deep(ul > li) {
  position: relative;
  padding-left: 1.125rem;
  margin: 0;
}

.detail-prose :deep(ul > li::before) {
  content: "";
  position: absolute;
  top: 0.62em;
  left: 0.15rem;
  width: 5px;
  height: 5px;
  border-radius: 9999px;
  background-color: var(--color-primary-500);
}

.detail-prose :deep(ul ul) {
  margin-top: 0.375rem;
  margin-bottom: 0.25rem;
  gap: 0.35rem;
}

.detail-prose :deep(ul ul > li::before) {
  opacity: 0.55;
}

.detail-prose :deep(ol > li::marker) {
  color: var(--color-gray-400);
  font-weight: 500;
}

:global(.dark) .detail-prose :deep(ol > li::marker) {
  color: var(--color-zinc-500);
}

.tech-summary,
.tool-params-summary {
  list-style: none;
  display: flex;
  align-items: center;
  gap: 0.45rem;
  cursor: pointer;
}

.tool-params-summary {
  display: inline-flex;
  gap: 0.35rem;
}

.tech-summary::-webkit-details-marker,
.tool-params-summary::-webkit-details-marker {
  display: none;
}

.tech-summary::before,
.tool-params-summary::before {
  content: "";
  inline-size: 0.9em;
  block-size: 0.9em;
  flex-shrink: 0;
  background-color: currentColor;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='currentColor'%3E%3Cpath fill-rule='evenodd' d='M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z' clip-rule='evenodd'/%3E%3C/svg%3E") no-repeat center / contain;
  rotate: -90deg;
}

.tech-summary:dir(rtl)::before,
.tool-params-summary:dir(rtl)::before {
  rotate: 90deg;
}

details.tech-details[open] > .tech-summary::before,
details.tool-params-details[open] > .tool-params-summary::before {
  rotate: 0deg;
}

details.tech-details::details-content,
details.tool-params-details::details-content {
  interpolate-size: allow-keywords;
  overflow: clip;
  contain: layout;
}

details.tech-details:not([open])::details-content,
details.tool-params-details:not([open])::details-content {
  block-size: 0;
}

@media (prefers-reduced-motion: no-preference) {
  .tech-summary::before,
  .tool-params-summary::before {
    transition: rotate 0.2s ease-out;
  }

  details.tech-details::details-content,
  details.tool-params-details::details-content {
    transition-property: block-size, content-visibility, display;
    transition-duration: 220ms;
    transition-timing-function: ease-out;
    transition-behavior: allow-discrete;
  }
}
</style>
