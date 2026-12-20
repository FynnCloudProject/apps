type DOMPurifyInstance = typeof import('dompurify').default

let domPurifyPromise: Promise<DOMPurifyInstance> | null = null

function loadDOMPurify(): Promise<DOMPurifyInstance> {
  domPurifyPromise ??= import('dompurify').then((mod) => mod.default ?? (mod as unknown as DOMPurifyInstance))
  return domPurifyPromise
}

const MARKDOWN_ELEMENTS = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'br', 'hr',
  'strong', 'b', 'em', 'i', 'del', 's', 'sup', 'sub', 'kbd',
  'code', 'pre', 'blockquote',
  'ul', 'ol', 'li',
  'a', 'img',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'div', 'span', 'details', 'summary'
]

const MARKDOWN_ATTRIBUTES = [
  'href', 'title', 'target', 'rel',
  'src', 'alt', 'width', 'height',
  'class', 'id', 'align', 'colspan', 'rowspan', 'open'
]

const SVG_ALLOWED_TAGS = [
  'svg', 'g', 'path', 'circle', 'rect', 'line',
  'polyline', 'polygon', 'ellipse', 'defs', 'clipPath', 'mask', 'title', 'desc'
]

const SVG_ALLOWED_ATTRS = [
  'xmlns', 'viewBox', 'fill', 'fill-opacity', 'fill-rule', 'clip-rule',
  'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin',
  'stroke-dasharray', 'stroke-dashoffset', 'stroke-miterlimit', 'stroke-opacity',
  'opacity', 'd', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2',
  'points', 'transform', 'id', 'clip-path', 'mask', 'aria-hidden', 'role', 'focusable'
]

const SAFE_LINK_PROTOCOL = /^(?:https?:|mailto:)/i
const SAFE_IMAGE_PROTOCOL = /^https?:/i

function isSafeUrl(raw: string, allowMailto: boolean): boolean {
  const trimmed = raw.trim()
  if (!trimmed) return false
  if (trimmed.startsWith('#')) return true
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true
  try {
    const parsed = new URL(trimmed)
    return allowMailto ? SAFE_LINK_PROTOCOL.test(parsed.protocol) : SAFE_IMAGE_PROTOCOL.test(parsed.protocol)
  } catch {
    return false
  }
}

function hardenRenderedLinksAndImages(root: HTMLElement): void {
  for (const anchor of Array.from(root.querySelectorAll('a'))) {
    const href = anchor.getAttribute('href')
    if (!href || !isSafeUrl(href, true)) {
      anchor.removeAttribute('href')
      anchor.removeAttribute('target')
      anchor.removeAttribute('rel')
      continue
    }
    if (/^https?:/i.test(href.trim())) {
      anchor.setAttribute('target', '_blank')
      anchor.setAttribute('rel', 'noopener noreferrer')
    } else {
      anchor.removeAttribute('target')
    }
  }

  for (const img of Array.from(root.querySelectorAll('img'))) {
    const src = img.getAttribute('src')
    if (!src || !isSafeUrl(src, false)) {
      img.remove()
      continue
    }
    img.setAttribute('loading', 'lazy')
    img.setAttribute('referrerpolicy', 'no-referrer')
  }
}

/**
 * Safely sanitizes and inserts untrusted Markdown HTML into `el` using the native
 * Sanitizer API (`Element.prototype.setHTML()`) when available, with a code-split
 * DOMPurify fallback matching native strictness.
 */
export async function safeSetMarkdownHtml(
  el: HTMLElement,
  html: string,
  isStale?: () => boolean
): Promise<void> {
  if (!html) {
    el.replaceChildren()
    return
  }

  const elementWithSetHTML = el as HTMLElement & {
    setHTML?: (input: string, options?: { sanitizer?: { elements?: string[]; attributes?: string[] } }) => void
  }

  if (typeof Element !== 'undefined' && 'setHTML' in Element.prototype && typeof elementWithSetHTML.setHTML === 'function') {
    if (isStale?.()) return
    elementWithSetHTML.setHTML(html, {
      sanitizer: {
        elements: MARKDOWN_ELEMENTS,
        attributes: MARKDOWN_ATTRIBUTES
      }
    })
  } else {
    const DOMPurify = await loadDOMPurify()
    if (isStale?.()) return
    const clean = DOMPurify.sanitize(html, {
      ALLOWED_TAGS: [...MARKDOWN_ELEMENTS, '#text'],
      ALLOWED_ATTR: MARKDOWN_ATTRIBUTES,
      ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|\/(?!\/)|#)/i,
      ALLOW_ARIA_ATTR: false,
      ALLOW_DATA_ATTR: false,
      KEEP_CONTENT: false
    })
    el.innerHTML = clean
  }

  hardenRenderedLinksAndImages(el)
}

/**
 * Strictly sanitizes a vector icon SVG string, allowing only safe static geometry elements
 * and presentation attributes (blocking script, foreignObject, style, links, animations,
 * external references, and event handlers).
 */
export async function sanitizeIconSvg(rawSvg: string): Promise<string | null> {
  if (!rawSvg || !rawSvg.includes('<svg')) return null
  const DOMPurify = await loadDOMPurify()
  const clean = DOMPurify.sanitize(rawSvg.trim(), {
    USE_PROFILES: { svg: true, svgFilters: false },
    ALLOWED_TAGS: SVG_ALLOWED_TAGS,
    ALLOWED_ATTR: SVG_ALLOWED_ATTRS,
    FORBID_TAGS: [
      'script', 'foreignObject', 'iframe', 'object', 'embed', 'style',
      'a', 'use', 'image', 'animate', 'animateMotion', 'animateTransform',
      'set', 'handler', 'filter', 'linearGradient', 'radialGradient', 'pattern'
    ],
    FORBID_ATTR: ['href', 'xlink:href', 'style', 'width', 'height'],
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
    KEEP_CONTENT: false
  })

  if (!clean || !clean.includes('<svg')) return null

  if (typeof DOMParser !== 'undefined' && typeof XMLSerializer !== 'undefined') {
    const doc = new DOMParser().parseFromString(clean, 'image/svg+xml')
    if (doc.querySelector('parsererror')) return null
    const root = doc.documentElement
    if (!root || root.tagName.toLowerCase() !== 'svg') return null
    root.removeAttribute('width')
    root.removeAttribute('height')
    return new XMLSerializer().serializeToString(root)
  }

  return clean
}

/**
 * Safely renders a previously sanitized SVG string into `el` via DOMParser + importNode,
 * avoiding raw innerHTML / v-html assignment.
 */
export function safeRenderIconSvg(el: HTMLElement, sanitizedSvg: string): boolean {
  if (typeof DOMParser === 'undefined' || !sanitizedSvg) {
    el.replaceChildren()
    return false
  }
  const doc = new DOMParser().parseFromString(sanitizedSvg, 'image/svg+xml')
  if (doc.querySelector('parsererror')) {
    el.replaceChildren()
    return false
  }
  const root = doc.documentElement
  if (!root || root.tagName.toLowerCase() !== 'svg') {
    el.replaceChildren()
    return false
  }
  el.replaceChildren(document.importNode(root, true))
  return true
}
