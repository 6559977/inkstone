import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { t } from '../lib/i18n'

GlobalWorkerOptions.workerSrc = workerUrl

function element(tag: 'span' | 'button', className: string) {
  const node = document.createElement(tag)
  node.className = className
  return node
}

function control(symbol: string, label: string, action: () => void) {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = symbol
  button.setAttribute('aria-label', label)
  button.title = label
  button.addEventListener('click', action)
  return button
}

async function renderPage(pdf: PDFDocumentProxy, number: number, pixelWidth: number) {
  const page = await pdf.getPage(number)
  const natural = page.getViewport({ scale: 1 })
  const ratio = natural.height / natural.width
  const width = Math.min(pixelWidth, 6144, 6144 / ratio, Math.sqrt(12_000_000 / ratio))
  const viewport = page.getViewport({ scale: width / natural.width })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  canvas.className = 'editor-pdf-preview'
  canvas.setAttribute('aria-hidden', 'true')
  await page.render({ canvas, viewport }).promise
  return canvas
}

function watchPages(pdf: PDFDocumentProxy, root: HTMLElement, slots: HTMLElement[], minPixelRatio = 2) {
  const visible = new Set<HTMLElement>()
  const indices = new Map(slots.map((slot, index) => [slot, index]))
  const rendering = new Set<HTMLElement>()
  const requestedWidths = new WeakMap<HTMLElement, number>()
  const getPixelWidth = (slot: HTMLElement) => Math.ceil(slot.clientWidth * Math.max(minPixelRatio, window.devicePixelRatio || 1))
  let active = true

  const render = async (slot: HTMLElement) => {
    const width = getPixelWidth(slot)
    if (!active || !visible.has(slot) || !width || rendering.has(slot) ||
      requestedWidths.get(slot) === width) return
    requestedWidths.set(slot, width)
    rendering.add(slot)
    try {
      const canvas = await renderPage(pdf, indices.get(slot)! + 1, width)
      if (active && visible.has(slot) && slot.isConnected && getPixelWidth(slot) === width) {
        slot.style.aspectRatio = canvas.width + ' / ' + canvas.height
        slot.replaceChildren(canvas)
      }
    } catch {
      if (active && visible.has(slot) && slot.isConnected && !slot.firstChild) {
        slot.textContent = t('editor.pdf_preview_failed')
      }
    } finally {
      rendering.delete(slot)
      if (getPixelWidth(slot) !== width) void render(slot)
    }
  }

  const resize = new ResizeObserver((entries) => {
    for (const entry of entries) void render(entry.target as HTMLElement)
  })
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const slot = entry.target as HTMLElement
      if (entry.isIntersecting) {
        visible.add(slot)
        resize.observe(slot)
        void render(slot)
      } else {
        visible.delete(slot)
        resize.unobserve(slot)
        requestedWidths.delete(slot)
        slot.replaceChildren()
      }
    }
  }, { root, rootMargin: '180px 0px' })
  for (const slot of slots) observer.observe(slot)
  return () => {
    active = false
    observer.disconnect()
    resize.disconnect()
  }
}

function addFullscreenControl(card: HTMLElement, tools: HTMLElement, onChange?: () => void) {
  if (!document.fullscreenEnabled || typeof card.requestFullscreen !== 'function') return
  const button = control('\u26F6', t('editor.pdf_fullscreen'), () => {
    const transition = document.fullscreenElement === card ? document.exitFullscreen() : card.requestFullscreen()
    void transition.catch(() => {})
  })
  button.classList.add('editor-pdf-fullscreen')
  button.setAttribute('aria-pressed', 'false')
  const update = () => {
    const fullscreen = document.fullscreenElement === card
    if (button.getAttribute('aria-pressed') === String(fullscreen)) return
    const label = t(fullscreen ? 'editor.pdf_exit_fullscreen' : 'editor.pdf_fullscreen')
    button.title = label
    button.setAttribute('aria-label', label)
    button.setAttribute('aria-pressed', String(fullscreen))
    onChange?.()
  }
  tools.append(button)
  document.addEventListener('fullscreenchange', update)
  return () => {
    document.removeEventListener('fullscreenchange', update)
    button.remove()
  }
}

function setupReader(pdf: PDFDocumentProxy, card: HTMLElement, tools: HTMLElement, status: HTMLElement, ratio: string, filename: string) {
  const body = element('span', 'editor-pdf-body')
  const rail = element('span', 'editor-pdf-thumbnails')
  rail.hidden = true
  const pages = element('span', 'editor-pdf-pages')
  pages.tabIndex = 0
  pages.setAttribute('role', 'region')
  pages.setAttribute('aria-label', filename)
  body.append(rail, pages)
  card.append(body)

  const pageSlots: HTMLElement[] = []
  const thumbnailSlots: HTMLElement[] = []
  let currentPage = 1
  let zoom = 100
  let stopThumbnails: (() => void) | undefined
  const pageInput = document.createElement('input')
  pageInput.type = 'number'
  pageInput.min = '1'
  pageInput.max = String(pdf.numPages)
  pageInput.value = '1'
  pageInput.setAttribute('aria-label', t('editor.pdf_page_number'))
  const total = element('span', 'editor-pdf-total')
  total.textContent = '/ ' + pdf.numPages
  const zoomLabel = element('span', 'editor-pdf-zoom')
  zoomLabel.textContent = '100%'
  const selectPage = (number: number) => {
    const index = Math.min(Math.max(1, Math.round(number) || 1), pdf.numPages) - 1
    const slot = pageSlots[index]
    if (slot) pages.scrollTop = slot.offsetTop
    pageInput.value = String(index + 1)
  }
  pageInput.addEventListener('change', () => selectPage(Number(pageInput.value)))
  pageInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { event.preventDefault(); selectPage(Number(pageInput.value)) }
  })
  const updateZoom = (delta: number) => {
    zoom = Math.min(200, Math.max(50, zoom + delta))
    pages.style.setProperty('--pdf-zoom', zoom + '%')
    zoomLabel.textContent = zoom + '%'
    selectPage(currentPage)
  }
  const thumbnailButton = control('\u25A4', t('editor.pdf_thumbnails'), () => {
    rail.hidden = !rail.hidden
    thumbnailButton.setAttribute('aria-expanded', String(!rail.hidden))
    if (rail.hidden) {
      stopThumbnails?.()
      stopThumbnails = undefined
      thumbnailSlots.forEach((slot) => slot.replaceChildren())
    } else {
      stopThumbnails = watchPages(pdf, rail, thumbnailSlots, 1)
    }
  })
  thumbnailButton.setAttribute('aria-expanded', 'false')
  tools.append(thumbnailButton, pageInput, total, control('\u2212', t('editor.pdf_zoom_out'), () => updateZoom(-25)), zoomLabel, control('+', t('editor.pdf_zoom_in'), () => updateZoom(25)))

  let fullscreenFrame = 0
  const disposeFullscreen = addFullscreenControl(card, tools, () => {
    const page = currentPage
    window.cancelAnimationFrame(fullscreenFrame)
    fullscreenFrame = window.requestAnimationFrame(() => selectPage(page))
  })

  for (let index = 0; index < pdf.numPages; index++) {
    const page = element('span', 'editor-pdf-page')
    page.style.aspectRatio = ratio
    pages.append(page)
    pageSlots.push(page)
    const thumbnail = control(String(index + 1), t('editor.pdf_page_number') + ' ' + (index + 1), () => selectPage(index + 1))
    const slot = element('span', 'editor-pdf-thumbnail-page')
    slot.style.aspectRatio = ratio
    thumbnail.prepend(slot)
    rail.append(thumbnail)
    thumbnailSlots.push(slot)
  }
  let frame = 0
  pages.addEventListener('scroll', () => {
    window.cancelAnimationFrame(frame)
    frame = window.requestAnimationFrame(() => {
      const top = pages.scrollTop + 36
      const index = pageSlots.findIndex((slot) => slot.offsetTop + slot.offsetHeight > top)
      if (index >= 0) {
        currentPage = index + 1
        if (document.activeElement !== pageInput) pageInput.value = String(currentPage)
      }
    })
  })
  const stopPages = watchPages(pdf, pages, pageSlots)
  status.remove()
  return () => {
    stopPages()
    stopThumbnails?.()
    window.cancelAnimationFrame(frame)
    window.cancelAnimationFrame(fullscreenFrame)
    disposeFullscreen?.()
  }
}

export function mountPdfPreviews(host: HTMLElement, onResize: () => void = () => {}): () => void {
  const cleanups: Array<() => void> = []
  for (const link of host.querySelectorAll<HTMLAnchorElement>('a[href^="/api/files/"], a[data-share-pdf]')) {
    const href = link.getAttribute('href') ?? link.dataset.sharePdf
    const filename = link.textContent?.trim()
    if (!href || !/^\/api\/files\/[0-9a-hjkmnp-tv-z]{26}(?:\?share=[0-9a-hjkmnp-tv-z]{20})?$/i.test(href) || !filename || !/\.pdf$/i.test(filename)) continue

    const card = element('span', 'editor-pdf-card')
    card.dataset.pdfAttachment = ''
    const header = element('span', 'editor-pdf-header')
    const tools = element('span', 'editor-pdf-tools')
    const status = element('span', 'editor-pdf-status')
    const message = element('span', 'editor-pdf-message')
    message.setAttribute('role', 'status')
    status.append(message)
    link.before(card)
    link.classList.add('editor-pdf-name')
    const title = element('span', 'editor-pdf-title')
    const type = element('span', 'editor-pdf-type')
    type.textContent = 'PDF'
    type.setAttribute('aria-hidden', 'true')
    title.append(type, link)
    header.append(title, tools)
    card.append(header, status)
    onResize()

    let cancelLoad: (() => void) | undefined
    const useNative = link.hasAttribute('href') && navigator.pdfViewerEnabled
    const load = () => {
      message.textContent = t('common.loading')
      retry.disabled = true
      const controller = new AbortController()
      let task: ReturnType<typeof getDocument> | undefined
      let active = true
      let stopReader: (() => void) | undefined
      const cancel = () => {
        if (!active) return
        active = false
        window.clearTimeout(timeout)
        stopReader?.()
        controller.abort()
        void task?.destroy().catch(() => {})
      }
      const fail = () => {
        if (!active) return
        cancel()
        message.textContent = t('editor.pdf_load_failed')
        retry.hidden = false
        retry.disabled = false
        onResize()
      }
      const timeout = window.setTimeout(fail, 30_000)
      cancelLoad = cancel

      void (async () => {
        const response = await fetch(href, { signal: controller.signal })
        if (!response.ok) throw new Error('Could not fetch PDF attachment')
        if (useNative && response.headers.get('Content-Type')?.split(';')[0]?.trim() === 'application/pdf') {
          const blob = await response.blob()
          if (!active) return
          const url = URL.createObjectURL(blob)
          const frame = document.createElement('iframe')
          frame.className = 'editor-pdf-native'
          frame.title = filename
          frame.src = url
          const container = element('span', 'editor-pdf-body')
          container.append(frame)
          clearTimeout(timeout)
          const disposeFullscreen = addFullscreenControl(card, tools)
          card.append(container)
          status.remove()
          stopReader = () => {
            container.remove()
            disposeFullscreen?.()
            URL.revokeObjectURL(url)
          }
          onResize()
          return
        }
        const data = await response.arrayBuffer()
        if (!active) return
        task = getDocument({ data, useWasm: false })
        const pdf = await task.promise
        const first = (await pdf.getPage(1)).getViewport({ scale: 1 })
        if (!active) return
        window.clearTimeout(timeout)
        stopReader = setupReader(pdf, card, tools, status, first.width + ' / ' + first.height, filename)
        onResize()
      })().catch(fail)
    }
    const retry = control(t('common.retry'), t('common.retry'), load)
    retry.classList.add('editor-pdf-retry')
    retry.hidden = true
    status.append(retry)
    load()
    cleanups.push(() => {
      cancelLoad?.()
      link.classList.remove('editor-pdf-name')
      card.replaceWith(link)
    })
  }
  return () => { for (const cleanup of cleanups) cleanup() }
}
