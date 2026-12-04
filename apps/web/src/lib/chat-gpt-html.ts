const ALLOWED_TAGS = new Set([
  'A',
  'B',
  'BLOCKQUOTE',
  'BR',
  'CODE',
  'DIV',
  'EM',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HR',
  'I',
  'IMG',
  'LI',
  'OL',
  'P',
  'PRE',
  'SPAN',
  'STRONG',
  'TABLE',
  'TBODY',
  'TD',
  'TH',
  'THEAD',
  'TR',
  'UL',
])

function safeHref(value: string | null): string | null {
  if (!value) return null
  const href = value.trim()
  if (/^https?:\/\//i.test(href) || href.startsWith('mailto:') || href.startsWith('#')) return href
  return null
}

function safeImageSrc(value: string | null): string | null {
  if (!value) return null
  const src = value.trim()
  if (/^https?:\/\//i.test(src)) return src
  if (/^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,/i.test(src)) return src
  if (src.startsWith('blob:')) return src
  return null
}

/** Keep ChatGPT-style HTML safe enough for panel preview (images, code, lists). */
export function sanitizeChatGptHtml(html: string): string {
  if (typeof document === 'undefined') return ''
  const template = document.createElement('template')
  template.innerHTML = html

  const walk = (node: Node) => {
    if (node.nodeType === Node.COMMENT_NODE) {
      node.parentNode?.removeChild(node)
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const el = node as HTMLElement
    const tag = el.tagName

    if (!ALLOWED_TAGS.has(tag)) {
      const parent = el.parentNode
      if (!parent) return
      while (el.firstChild) parent.insertBefore(el.firstChild, el)
      parent.removeChild(el)
      return
    }

    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase()
      if (name.startsWith('on') || name === 'style' || name === 'srcset') {
        el.removeAttribute(attr.name)
        continue
      }
      if (tag === 'A' && name === 'href') {
        const href = safeHref(attr.value)
        if (!href) el.removeAttribute('href')
        else {
          el.setAttribute('href', href)
          el.setAttribute('target', '_blank')
          el.setAttribute('rel', 'noopener noreferrer')
        }
        continue
      }
      if (tag === 'IMG' && name === 'src') {
        const src = safeImageSrc(attr.value)
        if (!src) el.removeAttribute('src')
        else el.setAttribute('src', src)
        continue
      }
      if (tag === 'IMG' && (name === 'alt' || name === 'title')) continue
      if (tag === 'A' && (name === 'title' || name === 'target' || name === 'rel')) continue
      el.removeAttribute(attr.name)
    }

    ;[...el.childNodes].forEach(walk)
  }

  ;[...template.content.childNodes].forEach(walk)
  return template.innerHTML.trim()
}

export function htmlLooksRich(html: string): boolean {
  return /<[a-z][\s\S]*>/i.test(html)
}

/** Turn markdown image lines and bare image URLs into <img> tags for preview. */
export function enrichPlainTextAsHtml(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

  const withMdImages = escaped.replace(
    /!\[([^\]]*)\]\((https?:\/\/[^)\s]+|data:image\/[^)\s]+)\)/g,
    (_match, alt: string, src: string) =>
      `<img src="${src}" alt="${alt}" />`,
  )

  const withBareUrls = withMdImages.replace(
    /(^|[\s>])(https?:\/\/\S+\.(?:png|jpe?g|gif|webp)(?:\?\S*)?)/gi,
    (_match, before: string, url: string) => `${before}<img src="${url}" alt="" />`,
  )

  return withBareUrls
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split('\n').join('<br />')
      return `<p>${lines}</p>`
    })
    .join('')
}

export async function fileToDataUrl(file: File): Promise<string> {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(file)
  })
}

/** Wrap each <img> with a removable chrome control (indices match removeImageAt). */
export function decorateImagesForRemoval(html: string): string {
  if (typeof document === 'undefined' || !html.trim()) return html
  const template = document.createElement('template')
  template.innerHTML = html
  const images = [...template.content.querySelectorAll('img')]
  images.forEach((img, index) => {
    if (img.closest('.calidad-chatgpt-img-wrap')) {
      img.closest('.calidad-chatgpt-img-wrap')?.setAttribute('data-img-index', String(index))
      const btn = img.closest('.calidad-chatgpt-img-wrap')?.querySelector('[data-remove-img]')
      btn?.setAttribute('data-remove-img', String(index))
      return
    }
    const wrap = document.createElement('span')
    wrap.className = 'calidad-chatgpt-img-wrap'
    wrap.setAttribute('data-img-index', String(index))
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'calidad-chatgpt-img-remove'
    button.setAttribute('data-remove-img', String(index))
    button.setAttribute('aria-label', 'Remove image')
    button.title = 'Remove image'
    button.textContent = '×'
    img.replaceWith(wrap)
    wrap.appendChild(button)
    wrap.appendChild(img)
  })
  return template.innerHTML.trim()
}

/** Remove the nth image (and an empty wrapping <p>) from sanitized HTML. */
export function removeImageAt(html: string, index: number): string {
  if (typeof document === 'undefined') return html
  const template = document.createElement('template')
  template.innerHTML = html
  const images = [...template.content.querySelectorAll('img')]
  const img = images[index]
  if (!img) return html

  const wrap = img.closest('.calidad-chatgpt-img-wrap')
  const target = wrap ?? img
  const parent = target.parentElement
  target.remove()

  if (
    parent &&
    parent.tagName === 'P' &&
    parent.childNodes.length === 0 &&
    !(parent.textContent ?? '').trim()
  ) {
    parent.remove()
  }

  // Re-index any remaining wraps after plain removal (decorate will fix on next render).
  return template.innerHTML.trim()
}

export function countImages(html: string): number {
  if (typeof document === 'undefined' || !html.trim()) return 0
  const template = document.createElement('template')
  template.innerHTML = html
  return template.content.querySelectorAll('img').length
}
