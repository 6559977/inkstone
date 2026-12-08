import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { GlobalWorkerOptions, getDocument, type PDFDocumentLoadingTask } from 'pdfjs-dist/legacy/build/pdf.mjs'

GlobalWorkerOptions.workerSrc = workerUrl

export function mountPdfPreviews(host: HTMLElement, onResize: () => void): () => void {
  const tasks: PDFDocumentLoadingTask[] = []
  let active = true

  for (const link of host.querySelectorAll<HTMLAnchorElement>('a[href^="/api/files/"]')) {
    const href = link.getAttribute('href')
    const filename = link.textContent?.trim()
    if (!href || !/^\/api\/files\/[0-9a-hjkmnp-tv-z]{26}$/.test(href) || !filename || !/\.pdf$/i.test(filename)) continue

    link.dataset.pdfAttachment = ''
    const task = getDocument({ url: href, useWasm: false })
    tasks.push(task)
    void (async () => {
      const pdf = await task.promise
      if (!active) return
      const page = await pdf.getPage(1)
      if (!active) return
      const natural = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: 1000 / Math.max(natural.width, natural.height) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      canvas.className = 'editor-pdf-preview'
      canvas.setAttribute('role', 'img')
      canvas.setAttribute('aria-label', filename)
      await page.render({ canvas, viewport }).promise
      if (!active) return
      link.before(canvas)
      onResize()
    })().catch(() => {
      // The original attachment link stays available if PDF rendering fails.
    })
  }

  return () => {
    active = false
    for (const task of tasks) void task.destroy().catch(() => {})
  }
}
