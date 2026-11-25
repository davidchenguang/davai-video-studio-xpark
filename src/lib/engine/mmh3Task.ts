// The mmh3 side of a render: what a request carries, and the wait for the
// artifact that comes back.
//
// mmh3 is not ComfyUI. It takes a form of options, runs its own recipes, and
// answers with a job the client polls. Nothing here touches the ComfyUI graph
// pipeline; the only thing the two share is the local output folder.

import type { Mmh3File, Mmh3Job } from '../../types'
import type { EngineConfig } from './engines'
import { mmh3ImageFields, mmh3VideoRecipe, type Mmh3Recipe, type Mmh3RecipeId } from './mmh3Recipe'
import { frameCount } from '../workflow'

/** How often the task is asked about. A second is enough for a step counter. */
export const MMH3_POLL_MS = 1_500

export type Mmh3VideoRequest = {
  engine: EngineConfig
  recipe: Mmh3RecipeId
  /** The engine's own recipe options. When the engine answered, its option
   *  keys ARE the form fields, so the values go into the request as they are. */
  serverOptions?: Record<string, string | number | null>
  prompt: string
  seed?: number
  width?: number
  height?: number
  /** The length in seconds; mmh3 counts frames. */
  duration?: number
  steps?: number
  shiftVideo?: number
  shiftAudio?: number
  firstFrame?: string
  lastFrame?: string
  /** Mid-video anchors: the i-th image anchors the i-th frame index. Exclusive
   * with first/last-frame and the reference family on the engine side. */
  keyframes?: Array<{ frameIndex: number; path: string }>
  referenceImages?: string[]
  referenceVideos?: string[]
  referenceAudios?: string[]
}

export type Mmh3ImageRequest = {
  engine: EngineConfig
  prompt: string
  /** The picture model the registry knows; unset means the server's
   *  --image-model default runs. */
  model?: string
  width?: number
  height?: number
  steps?: number
  seed?: number
  referenceImages?: string[]
}

export type Mmh3Request = {
  /** The instance the request goes to. */
  baseUrl: string
  recipe: Mmh3Recipe
  fields: Record<string, string | number>
  files: Mmh3File[]
  /** Repeatable text fields: each entry is its own value under one name, in
   *  order. The server pairs the i-th frame-index with the i-th keyframe, so
   *  joining them into one space-separated value would be rejected. */
  repeats?: Array<{ name: string; value: string }>
}

/** The instance a recipe runs on: the fast tier has one of its own. */
export function mmh3BaseUrl(engine: EngineConfig, recipe: Pick<Mmh3Recipe, 'target'>): string {
  const base = recipe.target === 'fast' ? (engine.fastBaseUrl?.trim() || engine.baseUrl) : engine.baseUrl
  return base.replace(/\/+$/, '')
}

/** The form a video request sends. */
/** The machine-level options a request may never set: they belong to the
 *  instance, not to a generation. */
const MMH3_MACHINE_OPTIONS = ['models', 'dit', 'text-encoder', 'video-vae', 'audio-vae', 'devices', 'vram-budget', 'worker', 'worker-units', 'token']

export function mmh3VideoRequest(request: Mmh3VideoRequest): Mmh3Request {
  const recipe = mmh3VideoRecipe(request.recipe, { steps: request.steps, shiftVideo: request.shiftVideo, shiftAudio: request.shiftAudio })
  // The engine's recipe is the contract when the engine answered: its option
  // keys are the form fields and its values go in untouched. The local table
  // is the fallback for an engine that cannot be reached — and the only
  // source for the pih3 family, whose entries the engine does not publish.
  const fields: Record<string, string | number> = request.serverOptions && request.recipe !== 'pih3' && request.recipe !== 'pih3-dwd'
    ? Object.fromEntries(Object.entries(request.serverOptions)
      .filter(([name, value]) => value !== null && value !== undefined && !MMH3_MACHINE_OPTIONS.includes(name))
      .map(([name, value]) => [name, value as string | number]))
    : { ...recipe.fields }
  // The step count of a fixed recipe (turbo8's 8, pdmd's 2) is part of the
  // weights and stays the engine's. The standard recipe has no such number, so
  // the steps the user picked are what it runs on — the engine's own default
  // (20) would otherwise swallow the choice, and a render would quietly run
  // more steps than the picker says. The shifts are the same story: a canvas-
  // paired recipe owns its shifts, the standard recipe does not.
  if (request.recipe === 'off') {
    if (request.steps !== undefined) fields.steps = Math.max(1, Math.round(Number(request.steps) || 1))
    if (request.shiftVideo !== undefined) fields['shift-video'] = String(request.shiftVideo)
    if (request.shiftAudio !== undefined) fields['shift-audio'] = String(request.shiftAudio)
  }
  if (request.prompt.trim()) fields.prompt = request.prompt.trim()
  if (request.seed !== undefined) fields.seed = Math.round(request.seed)
  if (request.width) fields.width = Math.round(request.width)
  if (request.height) fields.height = Math.round(request.height)
  if (request.duration) fields.frames = frameCount(request.duration)
  const files: Mmh3File[] = []
  const repeats: Array<{ name: string; value: string }> = []
  if (request.firstFrame) files.push({ field: 'first-frame', path: request.firstFrame })
  if (request.lastFrame) files.push({ field: 'last-frame', path: request.lastFrame })
  for (const anchor of request.keyframes ?? []) {
    files.push({ field: 'keyframe', path: anchor.path })
    repeats.push({ name: 'frame-index', value: String(Math.round(anchor.frameIndex)) })
  }
  for (const path of request.referenceImages ?? []) files.push({ field: 'reference', path })
  for (const path of request.referenceVideos ?? []) files.push({ field: 'reference-video', path })
  for (const path of request.referenceAudios ?? []) files.push({ field: 'reference-audio', path })
  return { baseUrl: mmh3BaseUrl(request.engine, recipe), recipe, fields, files, ...(repeats.length ? { repeats } : {}) }
}

/** The form a picture request sends. */
export function mmh3ImageRequest(request: Mmh3ImageRequest): Mmh3Request {
  const fields: Record<string, string | number> = {
    ...mmh3ImageFields({ model: request.model, width: request.width, height: request.height, steps: request.steps, seed: request.seed }),
  }
  if (request.prompt.trim()) fields.prompt = request.prompt.trim()
  const files: Mmh3File[] = []
  for (const path of request.referenceImages ?? []) files.push({ field: 'reference', path })
  return { baseUrl: mmh3BaseUrl(request.engine, { target: 'main' }), recipe: { id: 'off', label: '生图', target: 'main', fields: {} }, fields, files }
}

/** The name a downloaded artifact takes in the output folder. */
export function mmh3OutputName(kind: 'video' | 'image', prompt: string): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-')
  const hint = prompt.trim().replace(/\s+/g, ' ').slice(0, 24).replace(/[\\/:*?"<>|]/g, '')
  const suffix = kind === 'video' ? 'mp4' : 'png'
  return `mmh3_${hint ? `${hint}_` : ''}${stamp}.${suffix}`
}

/** How many generations are ahead of this one in the server's queue. */
export async function mmh3QueueAhead(baseUrl: string, id: string): Promise<number> {
  try {
    const list = await window.minimax.mmh3List(baseUrl)
    const index = list.findIndex((job) => job.id === id)
    if (index < 0) return 0
    // The server answers newest first and runs oldest first, so everything
    // after this job in the list is still ahead of it.
    return list.slice(index + 1).filter((job) => job.state === 'queued' || job.state === 'running').length
  } catch {
    return 0
  }
}

export type Mmh3TaskUpdate = {
  state: Mmh3Job['state']
  step: number | null
  steps: number | null
  /** Seconds the just-finished step took; the ETA input. */
  stepSeconds: number | null
  /** The generations waiting ahead of this one. */
  ahead: number
  error: string | null
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new Error('mmh3 任务已中断。')); return }
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve() }, ms)
    const onAbort = () => { clearTimeout(timer); reject(new Error('mmh3 任务已中断。')) }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Waits for a generation to end. The update carries what the card shows:
 * the state, the step, how many generations are ahead of this one, and the
 * per-step seconds the engine just measured. The engine's cancelling /
 * cancelled states are terminal-adjacent and pass through untouched — a
 * cancelled job IS a terminal return, unlike the old soft-cancel race where
 * the client kept polling until the engine said done.
 */
export async function waitForMmh3Task(baseUrl: string, id: string, onUpdate: (update: Mmh3TaskUpdate) => void, signal?: AbortSignal): Promise<Mmh3Job> {
  for (;;) {
    if (signal?.aborted) throw new Error('mmh3 任务已中断。')
    const job = await window.minimax.mmh3Job(baseUrl, id)
    const ahead = job.state === 'queued' ? await mmh3QueueAhead(baseUrl, id) : 0
    onUpdate({ state: job.state, step: job.step, steps: job.steps, stepSeconds: job.stepSeconds, ahead, error: job.error })
    if (job.state === 'done' || job.state === 'failed' || job.state === 'cancelled') return job
    await delay(MMH3_POLL_MS, signal)
  }
}
