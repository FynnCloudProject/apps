<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import type { CatalogApp, InstalledAppInfo } from '../types'
import { isCompatible as checkCompatible } from '../utils/compatibility'
import AppVectorIcon from './AppVectorIcon.vue'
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

const heroImage = computed<string | null>(() => {
  if (!currentApp.value) return null
  if (currentApp.value.hero_url) return currentApp.value.hero_url
  if (currentApp.value.gallery && currentApp.value.gallery.length > 0) {
    return currentApp.value.gallery[0]
  }
  return null
})

const announceSlide = (idx: number) => {
  const item = props.apps[idx]
  if (!item || props.apps.length <= 1) return
  liveAnnouncement.value = `Slide ${idx + 1} of ${props.apps.length}: ${item.name}`
}

const next = (fromUser = true) => {
  if (props.apps.length > 1) {
    const target = (activeIndex.value + 1) % props.apps.length
    currentIndex.value = target
    if (fromUser) announceSlide(target)
  }
}

const prev = () => {
  if (props.apps.length > 1) {
    const target = (activeIndex.value - 1 + props.apps.length) % props.apps.length
    currentIndex.value = target
    announceSlide(target)
  }
}

const goTo = (idx: number) => {
  if (idx >= 0 && idx < props.apps.length && idx !== activeIndex.value) {
    currentIndex.value = idx
    announceSlide(idx)
  }
}

const prefersReducedMotion = (): boolean => {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

const startTimer = () => {
  if (props.apps.length > 1 && !timer && !prefersReducedMotion()) {
    timer = setInterval(() => next(false), 7000)
  }
}

const pauseTimer = () => {
  if (timer) {
    clearInterval(timer)
    timer = null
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
    aria-label="Featured application"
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
      <Transition name="hero-content" mode="out-in">
        <div
          :key="currentApp.id"
          class="flex flex-col justify-between gap-6 min-w-0 @4xl:py-1"
          :class="heroImage ? '@4xl:col-span-5' : 'max-w-2xl'"
        >
          <div>
            <!-- Top Eyebrow & Installed Status (clean editorial typography, no pills) -->
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
              <span class="font-semibold tracking-[0.1em] uppercase text-primary-600 dark:text-primary-400">
                Featured
              </span>

              <template v-if="hasUpdate">
                <span class="text-gray-300 dark:text-zinc-700" aria-hidden="true">·</span>
                <span class="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400">
                  <AppIcon name="heroicons:arrow-up-circle-20-solid" size="w-3.5 h-3.5" />
                  <span>Update available</span>
                </span>
              </template>

              <template v-else-if="installedInfo">
                <span class="text-gray-300 dark:text-zinc-700" aria-hidden="true">·</span>
                <span class="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                  <AppIcon name="heroicons:check-20-solid" size="w-3.5 h-3.5" />
                  <span>Installed</span>
                  <span
                    v-if="installedInfo.version"
                    class="font-mono text-[10.5px] text-emerald-600/70 dark:text-emerald-400/70"
                  >
                    v{{ installedInfo.version }}
                  </span>
                </span>
              </template>
            </div>

            <!-- App Identity -->
            <div class="mt-3.5 flex items-center gap-4 min-w-0">
              <div
                class="w-14 h-14 sm:w-15 sm:h-15 rounded-2xl shrink-0 flex items-center justify-center
                       bg-linear-to-b from-white to-primary-200/85 dark:from-neutral-800 dark:to-primary-950
                       border-[0.5px] border-primary-200/70 dark:border-white/[0.08]
                       shadow-[inset_0_2px_3px_rgba(255,255,255,0.9),0_8px_20px_-4px_rgba(0,0,0,0.12)]
                       dark:shadow-[inset_0_1px_2px_rgba(255,255,255,0.15),0_10px_24px_-4px_rgba(0,0,0,0.55)]
                       text-primary-600 dark:text-white transition-transform duration-300 group-hover:scale-[1.02]"
              >
                <AppVectorIcon :icon-url="currentApp.icon_url" :app-id="currentApp.id" size="w-8 h-8" />
              </div>

              <div class="min-w-0">
                <h2 class="text-2xl sm:text-[28px] font-normal tracking-tight text-gray-900 dark:text-white leading-tight truncate">
                  <a
                    :href="`/app/${currentApp.id}`"
                    class="hero-card-link focus:outline-none after:absolute after:inset-0 after:z-10"
                    @click="handleLinkClick"
                  >
                    {{ currentApp.name }}
                  </a>
                </h2>
                <p class="mt-0.5 text-xs text-gray-500 dark:text-zinc-400 truncate">
                  <span>by {{ currentApp.author || 'FynnCloud' }}</span>
                  <span v-if="currentApp.category" class="mx-1 text-gray-300 dark:text-zinc-700">·</span>
                  <span v-if="currentApp.category" class="capitalize">{{ currentApp.category }}</span>
                  <template v-if="!installedInfo && currentApp.version">
                    <span class="mx-1 text-gray-300 dark:text-zinc-700">·</span>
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

          <!-- Footer Actions + Optional Multi-Slide Carousel Controls -->
          <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div class="flex flex-wrap items-center gap-3.5">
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

            <div v-if="apps.length > 1" class="relative z-20 flex items-center gap-1.5" @click.stop>
              <button
                type="button"
                class="min-w-7 min-h-7 rounded-lg inline-flex items-center justify-center text-gray-500 hover:text-gray-900 hover:bg-gray-200/60 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer"
                aria-label="Previous featured app"
                @click="prev"
              >
                <AppIcon name="heroicons:chevron-left-20-solid" size="w-4 h-4" />
              </button>

              <nav class="flex items-center gap-0.5" aria-label="Choose a featured app">
                <button
                  v-for="(item, idx) in apps"
                  :key="item.id"
                  type="button"
                  class="min-w-6 min-h-6 flex items-center justify-center rounded-full cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-500"
                  :aria-label="`Show slide ${idx + 1}: ${item.name}`"
                  :aria-current="activeIndex === idx ? 'true' : undefined"
                  @click="goTo(idx)"
                >
                  <span
                    class="block h-1.5 rounded-full transition-all duration-200"
                    :class="
                      activeIndex === idx
                        ? 'w-5 bg-primary-600 dark:bg-primary-400'
                        : 'w-1.5 bg-gray-300 dark:bg-zinc-600 hover:bg-gray-400 dark:hover:bg-zinc-500'
                    "
                  />
                </button>
              </nav>

              <button
                type="button"
                class="min-w-7 min-h-7 rounded-lg inline-flex items-center justify-center text-gray-500 hover:text-gray-900 hover:bg-gray-200/60 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer"
                aria-label="Next featured app"
                @click="next(true)"
              >
                <AppIcon name="heroicons:chevron-right-20-solid" size="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </Transition>

      <!-- Right Floating App Window Preview (uncropped natural aspect ratio) -->
      <div v-if="heroImage" class="@4xl:col-span-7 min-w-0 flex items-center justify-center @4xl:justify-end">
        <div
          class="w-fit max-w-full p-1.5 rounded-xl bg-gray-950/[0.035] dark:bg-white/[0.04]
                 ring-1 ring-black/[0.07] dark:ring-white/[0.1]
                 shadow-[0_10px_28px_-8px_rgba(0,0,0,0.12)]
                 dark:shadow-[0_22px_48px_-14px_rgba(0,0,0,0.85)]
                 transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.012]"
        >
          <div class="overflow-clip rounded-lg ring-1 ring-black/[0.08] dark:ring-white/[0.08] bg-neutral-950">
            <Transition name="hero-fade" mode="out-in">
              <img
                :key="currentApp.id"
                :src="heroImage"
                :alt="`${currentApp.name} preview`"
                fetchpriority="high"
                :width="currentApp.hero_dimensions?.width"
                :height="currentApp.hero_dimensions?.height"
                class="w-auto h-auto max-w-full max-h-[260px] sm:max-h-[320px] block"
              />
            </Transition>
          </div>
        </div>
      </div>
    </div>

    <p class="sr-only" role="status" aria-live="polite">
      {{ liveAnnouncement }}
    </p>
  </section>
</template>
