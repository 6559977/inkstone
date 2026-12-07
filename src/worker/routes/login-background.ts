import { Hono } from 'hono'
import { LOGIN_BACKGROUND_MAX_BYTES } from '@shared/constants'
import type { AppBindings } from '../env'
import { ApiError } from '../lib/errors'
import { readImageSize } from '../lib/image'
import { readFormDataWithinLimit } from '../lib/request'
import { requireAuth } from '../middleware/auth'

export const loginBackgroundRoutes = new Hono<AppBindings>()
const backgroundKey = 'site/login-background'
const imageTypes = ['image/jpeg', 'image/png', 'image/webp']

loginBackgroundRoutes.get('/', async (c) => {
  if (c.env.FILES) {
    const photo = await c.env.FILES.get(backgroundKey)
    const mime = photo?.httpMetadata?.contentType
    if (photo && mime && imageTypes.includes(mime)) return c.body(photo.body, 200, { 'Content-Type': mime })
  } else if (c.env.FILES_KV) {
    const photo = await c.env.FILES_KV.getWithMetadata<{ mime: string }>(backgroundKey, 'stream')
    const mime = photo.metadata?.mime
    if (photo.value && mime && imageTypes.includes(mime)) return c.body(photo.value, 200, { 'Content-Type': mime })
  }
  return c.redirect('/login-seaside.jpg', 302)
})

loginBackgroundRoutes.put('/', requireAuth, async (c) => {
  if (c.get('user').role !== 'owner') throw ApiError.forbidden('Only the owner can change the login background')
  if (!c.env.FILES && !c.env.FILES_KV) throw new ApiError(503, 'storage_unavailable', 'Login background storage is not configured')
  const form = await readFormDataWithinLimit(c.req, LOGIN_BACKGROUND_MAX_BYTES + 8192)
  const file = form.get('image')
  if (!(file instanceof File) || !imageTypes.includes(file.type)) throw ApiError.badRequest('Choose a JPEG, PNG, or WebP image')
  if (file.size > LOGIN_BACKGROUND_MAX_BYTES) throw new ApiError(413, 'payload_too_large', 'The image must be no larger than 5 MiB')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const size = readImageSize(bytes, file.type)
  if (!size || size.width < 1 || size.height < 1 || size.width > 8192 || size.height > 8192 || size.width * size.height > 32_000_000) {
    throw ApiError.badRequest('Unsupported image or image dimensions')
  }
  if (c.env.FILES) {
    await c.env.FILES.put(backgroundKey, bytes, { httpMetadata: { contentType: file.type } })
  } else {
    await c.env.FILES_KV!.put(backgroundKey, bytes, { metadata: { mime: file.type } })
  }
  return c.json({ ok: true })
})

loginBackgroundRoutes.delete('/', requireAuth, async (c) => {
  if (c.get('user').role !== 'owner') throw ApiError.forbidden('Only the owner can change the login background')
  if (c.env.FILES) await c.env.FILES.delete(backgroundKey)
  else if (c.env.FILES_KV) await c.env.FILES_KV.delete(backgroundKey)
  return c.json({ ok: true })
})
