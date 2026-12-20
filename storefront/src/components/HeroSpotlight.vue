<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import type { CatalogApp, InstalledAppInfo } from '../types'
import { isCompatible as checkCompatible } from '../utils/compatibility'
import AppVectorIcon, { fetchAppIconSvg } from './AppVectorIcon.vue'
import AppButton from './AppButton.vue'
import AppIcon from './AppIcon.vue'

interface Props {
  apps: CatalogApp[]
  installedMap: Map<string, InstalledAppInfo>
  isEmbedded: boolean
  isInstalling?: (appId: string) => boolean
  hostVersion?: string | null
  hostApiVersion?: string | null
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'selectApp', appId: string): void
  (e: 'installApp', app: CatalogApp): void
  (e: 'openApp', app: CatalogApp): void
}>()

const currentIndex = ref(0)
const liveAnnouncement = ref('')
const isHoverOrFocusPaused = ref(false)
let timer: ReturnType<typeof setInterval> | null = null

const activeIndex = computed(() => {
  if (!props.apps.length) return 0
  return currentIndex.value % props.apps.length
})

const currentApp = computed<CatalogApp | null>(() => {
  if (!props.apps.length) return null
  return props.apps[activeIndex.value] || props.apps[0]
})

const installedInfo = computed<InstalledAppInfo | null>(() => {
  if (!currentApp.value) return null
  return props.installedMap.get(currentApp.value.id) || null
})

const hasUpdate = computed(() => {
  if (!installedInfo.value || !currentApp.value?.version) return false
  return installedInfo.value.version !== currentApp.value.version
})

const hasWebUi = computed(() => {
  const ui = currentApp.value?.manifest?.ui
  if (!ui) return false
  if (ui.app_switcher === false) return false
  return true
})

const currentIsInstalling = computed(() => {
  if (!currentApp.value || !props.isInstalling) return false
  return props.isInstalling(currentApp.value.id)
})

const currentHostVersion = computed(() => props.hostVersion || props.hostApiVersion || null)
const fynncloudRange = computed(() => currentApp.value?.manifest?.compatibility?.fynncloud || null)

const isCompatible = computed<boolean | null>(() => {
  if (!props.isEmbedded || !currentHostVersion.value) return null
  return checkCompatible(fynncloudRange.value, currentHostVersion.value)
})

const resolveAppHeroImage = (app: CatalogApp | null): string | null => {
  if (!app) return null
  if (app.hero_url) return app.hero_url
  if (app.gallery && app.gallery.length > 0) {
    return app.gallery[0]
  }
  return null
}

const heroImage = computed<string | null>(() => resolveAppHeroImage(currentApp.value))

const slideImages = computed(() =>
  props.apps.map((app) => ({
    id: app.id,
    name: app.name,
    url: resolveAppHeroImage(app),
    width: app.hero_dimensions?.width,
    height: app.hero_dimensions?.height
  }))
)

const announceSlide = (idx: number) => {
  const item = props.apps[idx]
  if (!item || props.apps.length <= 1) return
  liveAnnouncement.value = `Slide ${idx + 1} of ${props.apps.length}: ${item.name}`
}

const prefersReducedMotion = (): boolean => {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

const startTimer = () => {
  isHoverOrFocusPaused.value = false
  if (props.apps.length > 1 && !timer && !prefersReducedMotion()) {
    timer = setInterval(() => next(false), 7000)
  }
}

const pauseTimer = () => {
  isHoverOrFocusPaused.value = true
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

const restartTimer = () => {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
  if (!isHoverOrFocusPaused.value && props.apps.length > 1 && !prefersReducedMotion()) {
    timer = setInterval(() => next(false), 7000)
  }
}

const next = (fromUser = true) => {
  if (props.apps.length > 1) {
    const target = (activeIndex.value + 1) % props.apps.length
    currentIndex.value = target
    if (fromUser) {
      announceSlide(target)
      restartTimer()
    }
  }
}

const prev = () => {
  if (props.apps.length > 1) {
    const target = (activeIndex.value - 1 + props.apps.length) % props.apps.length
    currentIndex.value = target
    announceSlide(target)
    restartTimer()
  }
}

const goTo = (idx: number) => {
  if (idx >= 0 && idx < props.apps.length && idx !== activeIndex.value) {
    currentIndex.value = idx
    announceSlide(idx)
    restartTimer()
  }
}

const handleLinkClick = (e: MouseEvent) => {
  if (!currentApp.value) return
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
    return
  }
  e.preventDefault()
  emit('selectApp', currentApp.value.id)
}

onMounted(() => {
  for (const app of props.apps) {
    fetchAppIconSvg(app.icon_url, app.id).catch(() => {})
  }
  startTimer()
})

onUnmounted(() => {
  pauseTimer()
})
</script>

<template>
  <section
    v-if="currentApp"
    data-app-id="hero-spotlight"
    data-transition-key="hero-spotlight"
    :aria-roledescription="apps.length > 1 ? 'carousel' : undefined"
    aria-label="Featured applications"
    class="space-y-2.5"
  >
    <div class="flex items-center justify-between px-0.5">
      <span class="text-xs font-medium text-gray-500 dark:text-zinc-400">
        Featured
      </span>
    </div>

    <div
      class="@container group relative isolate w-full rounded-2xl overflow-clip select-none
             border border-gray-200/90 dark:border-zinc-800/90
             bg-white dark:bg-zinc-900/95
             has-[a.hero-card-link:focus-visible]:ring-2 has-[a.hero-card-link:focus-visible]:ring-primary-500/60
             shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_4px_20px_-6px_rgba(0,0,0,0.06)]
             dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_20px_48px_-16px_rgba(0,0,0,0.65)]
             hover:border-gray-300 dark:hover:border-zinc-700/90
             transition-[border-color,box-shadow] duration-300 ease-out"
      @mouseenter="pauseTimer"
      @mouseleave="startTimer"
      @focusin="pauseTimer"
      @focusout="startTimer"
    >
      <!-- Smooth oklab ambient lighting wash (no banded blur blob) -->
      <div
        class="pointer-events-none absolute inset-0 z-0 hero-spotlight-glow"
        aria-hidden="true"
      />
      <div
        class="pointer-events-none absolute inset-x-10 top-0 z-0 h-px bg-linear-to-r from-transparent via-primary-500/20 to-transparent dark:via-white/12"
        aria-hidden="true"
      />

      <!-- Fallback oversized watermark silhouette when no preview screenshot exists -->
      <div
        v-if="!heroImage"
        class="pointer-events-none select-none absolute -right-6 -bottom-10 z-0 text-primary-600/[0.05] dark:text-primary-400/[0.07] -rotate-12 transition-transform duration-500 group-hover:scale-105"
        aria-hidden="true"
      >
        <AppVectorIcon :icon-url="currentApp.icon_url" :app-id="currentApp.id" size="w-52 h-52" />
      </div>

      <div
        class="relative z-10 grid grid-cols-1 gap-6 p-5 sm:p-7 @4xl:gap-8"
        :class="heroImage ? '@4xl:grid-cols-12 @4xl:items-stretch' : ''"
      >
        <!-- Left Editorial Column -->
        <div
          class="flex flex-col justify-between gap-6 min-w-0 @4xl:py-1"
          :class="heroImage ? '@4xl:col-span-5' : 'max-w-2xl'"
        >
          <Transition name="hero-content" mode="out-in">
            <div :key="currentApp.id">
              <!-- App Identity -->
              <div class="flex items-center gap-4 min-w-0">
                <div
                  class="w-14 h-14 sm:w-15 sm:h-15 rounded-2xl shrink-0 flex items-center justify-center
                         bg-linear-to-b bg-origin-border from-white to-primary-200/85 dark:from-neutral-800 dark:to-primary-950
                         border-[0.5px] border-primary-200/70 dark:border-white/[0.08]
                         shadow-[inset_0_2px_3px_rgba(255,255,255,0.9),0_8px_20px_-4px_rgba(0,0,0,0.12)]
                         dark:shadow-[inset_0_1px_2px_rgba(255,255,255,0.15),0_10px_24px_-4px_rgba(0,0,0,0.55)]
                         text-primary-600 dark:text-white transition-transform duration-300 group-hover:scale-[1.02]"
                >
                  <AppVectorIcon :icon-url="currentApp.icon_url" :app-id="currentApp.id" size="w-8 h-8" />
                </div>

                <div class="min-w-0">
                  <div class="flex items-center gap-2 min-w-0">
                    <h2 class="text-2xl sm:text-[28px] font-normal tracking-tight text-gray-900 dark:text-white leading-tight truncate">
                      <a
                        :href="`/app/${currentApp.id}`"
                        class="hero-card-link focus:outline-none after:absolute after:inset-0 after:z-10"
                        @click="handleLinkClick"
                      >
                        {{ currentApp.name }}
                      </a>
                    </h2>
                    <span
                      v-if="installedInfo && !hasUpdate"
                      title="Installed"
                      class="inline-flex shrink-0 text-emerald-500 dark:text-emerald-400"
                    >
                      <AppIcon name="heroicons:check-circle-20-solid" size="w-4.5 h-4.5" />
                    </span>
                  </div>
                  <p class="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-gray-500 dark:text-zinc-400">
                    <span>by {{ currentApp.author || 'FynnCloud' }}</span>
                    <template v-if="currentApp.category">
                      <span class="text-gray-300 dark:text-zinc-700" aria-hidden="true">·</span>
                      <span class="capitalize">{{ currentApp.category }}</span>
                    </template>
                    <template v-if="hasUpdate">
                      <span class="text-gray-300 dark:text-zinc-700" aria-hidden="true">·</span>
                      <span class="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400">
                        Update available
                      </span>
                    </template>
                    <template v-else-if="installedInfo">
                      <span class="text-gray-300 dark:text-zinc-700" aria-hidden="true">·</span>
                      <span class="text-emerald-600 dark:text-emerald-400 font-medium">
                        Installed<template v-if="installedInfo.version"> v{{ installedInfo.version }}</template>
                      </span>
                    </template>
                    <template v-else-if="currentApp.version">
                      <span class="text-gray-300 dark:text-zinc-700" aria-hidden="true">·</span>
                      <span class="font-mono text-[11px] text-gray-400 dark:text-zinc-500">v{{ currentApp.version }}</span>
                    </template>
                  </p>
                </div>
              </div>

              <!-- Concise Value Summary -->
              <p class="mt-4 text-[13px] sm:text-sm text-gray-600 dark:text-zinc-300/90 leading-relaxed line-clamp-3">
                {{ currentApp.description }}
              </p>

              <p
                v-if="isCompatible === false && !installedInfo"
                class="mt-3 text-xs font-medium text-red-600 dark:text-red-400"
                :title="`Requires FynnCloud ${fynncloudRange} (current instance: v${currentHostVersion})`"
              >
                Requires FynnCloud {{ fynncloudRange }}
              </p>
            </div>
          </Transition>

          <!-- Footer Actions -->
          <div class="flex flex-wrap items-center gap-3.5 pt-1">
            <template v-if="isEmbedded">
              <template v-if="installedInfo">
                <AppButton
                  v-if="hasUpdate"
                  class="relative z-20"
                  variant="primary"
                  size="sm"
                  rounded="rounded-lg"
                  padding-x="px-3.5"
                  padding-y="py-1.5"
                  font-size="text-xs"
                  icon="heroicons:arrow-up-circle-20-solid"
                  :label="`Update to v${currentApp.version}`"
                  :loading="currentIsInstalling"
                  @click.stop="emit('installApp', currentApp)"
                />
                <AppButton
                  v-else-if="hasWebUi"
                  class="relative z-20"
                  variant="secondary"
                  size="sm"
                  rounded="rounded-lg"
                  padding-x="px-3.5"
                  padding-y="py-1.5"
                  font-size="text-xs"
                  icon="heroicons:arrow-top-right-on-square-20-solid"
                  label="Open"
                  @click.stop="emit('openApp', currentApp)"
                />

                <span
                  aria-hidden="true"
                  class="pointer-events-none inline-flex items-center gap-1 text-xs font-medium text-gray-500 dark:text-zinc-400 group-hover:text-gray-900 dark:group-hover:text-zinc-100 transition-colors"
                >
                  <span>View details</span>
                  <AppIcon
                    name="heroicons:chevron-right-20-solid"
                    size="w-3.5 h-3.5"
                    class="transition-transform duration-200 group-hover:translate-x-0.5"
                  />
                </span>
              </template>

              <template v-else>
                <AppButton
                  class="relative z-20"
                  variant="primary"
                  size="sm"
                  rounded="rounded-lg"
                  padding-x="px-3.5"
                  padding-y="py-1.5"
                  font-size="text-xs"
                  icon="heroicons:arrow-down-tray-20-solid"
                  label="Install"
                  :loading="currentIsInstalling"
                  :disabled="isCompatible === false"
                  @click.stop="emit('installApp', currentApp)"
                />

                <span
                  aria-hidden="true"
                  class="pointer-events-none inline-flex items-center gap-1 text-xs font-medium text-gray-500 dark:text-zinc-400 group-hover:text-gray-900 dark:group-hover:text-zinc-100 transition-colors"
                >
                  <span>Learn more</span>
                  <AppIcon
                    name="heroicons:chevron-right-20-solid"
                    size="w-3.5 h-3.5"
                    class="transition-transform duration-200 group-hover:translate-x-0.5"
                  />
                </span>
              </template>
            </template>

            <span
              v-else
              aria-hidden="true"
              class="pointer-events-none inline-flex items-center gap-1 text-[13px] font-medium text-primary-600 dark:text-primary-400 group-hover:text-primary-500 dark:group-hover:text-primary-300 transition-colors duration-200"
            >
              <span>Explore {{ currentApp.name }}</span>
              <AppIcon
                name="heroicons:chevron-right-20-solid"
                size="w-4 h-4"
                class="transition-transform duration-200 group-hover:translate-x-0.5"
              />
            </span>
          </div>
        </div>

        <!-- Right Floating App Window Preview (pre-mounted stack for zero-flash crossfade) -->
        <div v-if="heroImage" class="@4xl:col-span-7 min-w-0 flex items-center justify-center @4xl:justify-end">
          <div
            class="w-full max-w-[512px] p-1.5 rounded-xl bg-gray-950/[0.035] dark:bg-white/[0.04]
                   ring-1 ring-black/[0.07] dark:ring-white/[0.1]
                   shadow-[0_10px_28px_-8px_rgba(0,0,0,0.12)]
                   dark:shadow-[0_22px_48px_-14px_rgba(0,0,0,0.85)]
                   transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.012]"
          >
            <div
              class="grid aspect-[16/10] w-full overflow-clip rounded-lg ring-1 ring-black/[0.08] dark:ring-white/[0.08] bg-gray-100 dark:bg-zinc-950"
            >
              <template v-for="(slide, idx) in slideImages" :key="slide.id">
                <img
                  v-if="slide.url"
                  :src="slide.url"
                  :alt="idx === activeIndex ? `${slide.name} preview` : ''"
                  :aria-hidden="idx !== activeIndex"
                  :fetchpriority="idx === 0 ? 'high' : 'low'"
                  decoding="async"
                  :width="slide.width"
                  :height="slide.height"
                  class="col-start-1 row-start-1 w-full h-full object-cover block
                         transition-opacity motion-reduce:transition-none"
                  :class="
                    idx === activeIndex
                      ? 'opacity-100 z-10 duration-300 ease-out delay-0'
                      : 'opacity-0 z-0 pointer-events-none duration-0 delay-300'
                  "
                />
              </template>
            </div>
          </div>
        </div>
      </div>

      <!-- Bottom Featured App Tabs (multi-slide only) -->
      <nav
        v-if="apps.length > 1"
        aria-label="Featured applications"
        class="relative z-20 flex items-stretch overflow-x-auto scrollbar-hide
               border-t border-gray-200/75 dark:border-white/[0.06]
               divide-x divide-gray-200/75 dark:divide-white/[0.06]"
        @click.stop
        @keydown.left.prevent="prev"
        @keydown.right.prevent="next(true)"
      >
        <button
          v-for="(item, idx) in apps"
          :key="item.id"
          type="button"
          class="relative flex-1 min-w-40 flex items-center gap-2.5 px-5 sm:px-7 py-3 text-left transition-colors duration-200 cursor-pointer
                 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-primary-500"
          :class="
            activeIndex === idx
              ? 'bg-gray-900/[0.025] dark:bg-white/[0.03] text-gray-900 dark:text-white'
              : 'text-gray-500 hover:text-gray-800 hover:bg-gray-900/[0.015] dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-white/[0.015]'
          "
          :aria-current="activeIndex === idx ? 'true' : undefined"
          @click="goTo(idx)"
        >
          <span
            aria-hidden="true"
            class="pointer-events-none absolute inset-x-0 top-0 h-[2px] transition-opacity duration-200"
            :class="
              activeIndex === idx
                ? 'bg-primary-600/90 dark:bg-primary-400/90 opacity-100'
                : 'opacity-0'
            "
          />

          <span
            class="w-6 h-6 rounded-md shrink-0 flex items-center justify-center transition-colors duration-200"
            :class="
              activeIndex === idx
                ? 'bg-primary-500/12 text-primary-600 dark:bg-primary-400/15 dark:text-primary-300'
                : 'bg-gray-200/70 text-gray-500 dark:bg-white/[0.06] dark:text-zinc-400'
            "
          >
            <AppVectorIcon :icon-url="item.icon_url" :app-id="item.id" size="w-3.5 h-3.5" />
          </span>

          <span class="min-w-0 flex items-baseline gap-1.5 truncate">
            <span class="text-xs font-medium truncate">{{ item.name }}</span>
            <span
              v-if="item.category"
              class="text-[11px] capitalize truncate"
              :class="activeIndex === idx ? 'text-gray-500 dark:text-zinc-400' : 'text-gray-400 dark:text-zinc-500'"
            >
              {{ item.category }}
            </span>
          </span>
        </button>
      </nav>
    </div>

    <p class="sr-only" role="status" aria-live="polite">
      {{ liveAnnouncement }}
    </p>
  </section>
</template>
