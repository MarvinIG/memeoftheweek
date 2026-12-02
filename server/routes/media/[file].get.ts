import { defineEventHandler, getRouterParam, createError, setHeader } from 'h3'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { dataDir } from '../../utils/store.ts'
import { requireUser } from '../../utils/auth.ts'
export default defineEventHandler(async (event) => {
  requireUser(event)
  const file = getRouterParam(event, 'file') || ''
  if (!/^[a-f0-9-]{36}\.(webp|png|jpg)$/.test(file)) throw createError({ statusCode: 404 })
  let image: Buffer
  try { image = await readFile(resolve(dataDir, 'uploads', file)) } catch { throw createError({ statusCode: 404 }) }
  setHeader(event, 'Content-Type', file.endsWith('.jpg') ? 'image/jpeg' : file.endsWith('.png') ? 'image/png' : 'image/webp')
  setHeader(event, 'X-Content-Type-Options', 'nosniff')
  setHeader(event, 'Cache-Control', 'private, no-store')
  return image
})
