<script lang="ts">
import { sanitizeIconSvg, safeRenderIconSvg } from '../utils/sanitize'

const svgCache = new Map<string, string>()

export async function fetchAppIconSvg(iconUrl?: string | null, appId?: string): Promise<string | null> {
  const url = iconUrl || (appId ? `/apps/${encodeURIComponent(appId)}/icon.svg` : null)
  if (!url) return null

  const cached = svgCache.get(url)
  if (cached) return cached

  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const text = await res.text()
    const cleaned = await sanitizeIconSvg(text)
    if (cleaned) {
      svgCache.set(url, cleaned)
      return cleaned
    }
  } catch {
    // ignore fetch errors
  }
  return null
}
</script>

<script setup lang="ts">
import { ref, watch, onMounted, computed, nextTick } from 'vue'

const props = withDefaults(
  defineProps<{
    iconUrl?: string | null
    appId?: string
    icon?: string | null
    size?: string
  }>(),
  {
    iconUrl: null,
    appId: '',
    icon: null,
    size: 'w-6 h-6'
  }
)

const effectiveUrl = computed(() => {
  if (props.iconUrl) return props.iconUrl
  if (props.appId) return `/apps/${encodeURIComponent(props.appId)}/icon.svg`
  return null
})

const svgContent = ref<string | null>(
  effectiveUrl.value ? svgCache.get(effectiveUrl.value) ?? null : null
)
const svgContainerRef = ref<HTMLElement | null>(null)
const loading = ref(false)
const error = ref(false)

const renderSvgIntoContainer = () => {
  if (!svgContainerRef.value || !svgContent.value) return
  if (!safeRenderIconSvg(svgContainerRef.value, svgContent.value)) {
    error.value = true
  }
}

const loadIcon = async () => {
  const url = effectiveUrl.value
  if (!url) {
    error.value = true
    return
  }

  const cached = svgCache.get(url)
  if (cached) {
    svgContent.value = cached
    error.value = false
    loading.value = false
    await nextTick()
    renderSvgIntoContainer()
    return
  }

  loading.value = true
  error.value = false

  try {
    const cleaned = await fetchAppIconSvg(url)
    if (cleaned) {
      svgContent.value = cleaned
      await nextTick()
      renderSvgIntoContainer()
    } else {
      error.value = true
    }
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

watch([svgContainerRef, svgContent], () => {
  renderSvgIntoContainer()
})
watch(effectiveUrl, loadIcon)
onMounted(() => {
  if (svgContent.value) {
    renderSvgIntoContainer()
  } else {
    loadIcon()
  }
})
</script>

<template>
  <div
    class="shrink-0 inline-flex items-center justify-center transition-colors"
    :class="[size]"
  >
    <div
      v-if="svgContent && !error"
      ref="svgContainerRef"
      class="w-full h-full inline-flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&>svg]:max-w-full [&>svg]:max-h-full"
    />
    <div
      v-else-if="loading"
      class="w-full h-full animate-pulse bg-gray-200/50 dark:bg-neutral-700/50 rounded"
    />
    <svg
      v-else
      class="w-full h-full p-0.5 fill-current opacity-70"
      viewBox="0 0 24 24"
    >
      <path
        d="M12.378 1.602a.75.75 0 00-.756 0L3.422 6.27a.75.75 0 00-.422.668v10.124c0 .274.15.526.393.655l8.25 4.389a.75.75 0 00.714 0l8.25-4.389a.75.75 0 00.393-.655V6.938a.75.75 0 00-.422-.668l-8.2-4.668zM12 3.14l6.78 3.86-2.58 1.38-6.78-3.86L12 3.14zM4.5 7.82l6.75 3.84v7.72L4.5 15.54V7.82zm8.25 11.56v-7.72l6.75-3.84v7.72l-6.75 3.84z"
      />
    </svg>
  </div>
</template>
