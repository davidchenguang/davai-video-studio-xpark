import { app, BrowserWindow, dialog, ipcMain, nativeTheme, net, protocol, session } from 'electron'
import { constants, createReadStream, createWriteStream, existsSync } from 'node:fs'
import { copyFile, cp, mkdir, mkdtemp, readFile, readdir, realpath, rename, rmdir, stat, unlink, writeFile } from 'node:fs/promises'
import { writeAtomicFile } from './atomicFile.js'
import { cancelComfyPrompt } from './comfyCancellation.js'
import { deleteMedia } from './mediaDeletion.js'
import { isAbsolutePath, isPathInsideRoot } from './pathContainment.js'
import { readGpuTelemetry } from './gpuTelemetry.js'
import { shellFor, type NativeShell } from './nativeShellTheme.js'
import { restoreLegacyLocalStorage } from './legacyBrowserStorage.js'
import { buildPromptCompletionRequest } from './promptCompletion.js'
import { lmStudioEndpoint, parseLmStudioModels } from './lmStudioApi.js'
import { readLlmStream, type LlmStreamUpdate } from './llmStream.js'
import { mergeModelInventory, MODEL_KINDS, type ModelFile, type ModelKind } from './modelInventory.js'
import { mmh3Delete, mmh3Download, mmh3Interrupt, mmh3Job, mmh3List, mmh3Models, mmh3Recipes, mmh3Status, mmh3Submit, mmh3SubmitImage, releaseComfyMemory, type Mmh3FileField, type Mmh3FieldValue, type Mmh3RepeatField } from './mmh3Api.js'
import { normalizeEngines as defaultEngines, type EngineConfig } from './engineSettings.js'
import { basename, dirname, extname, isAbsolute, join, normalize, resolve, sep } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { networkInterfaces, tmpdir } from 'node:os'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import WebSocket from 'ws'

type GpuRouteDevice = 'auto' | 'cpu' | `gpu:${number}`
type GpuRoutingSettings = { preset: 'automatic' | 'single' | 'split' | 'custom'; strategy: 'resident' | 'sequential' | 'cpu-fallback'; diffusion: GpuRouteDevice; textEncoder: GpuRouteDevice; videoVae: GpuRouteDevice; audioVae: GpuRouteDevice; previewVae: GpuRouteDevice; allowOvercommit: boolean; preloadDiffusionDuringTextEncoding: boolean }

type GenerationDefaults = {
  resolution: string
  duration: number
  turbo: 'off' | '4' | '8'
  steps: number
  sampler: string
  scheduler: string
  experimentalSampling: boolean
  refImageSize: 'match' | 'max'
  livePreview: boolean
  sigmaShiftMode: 'model' | 'custom'
  shiftVideo: number
  shiftAudio: number
  loraStrength: number
  upscaleMode: 'off' | 'refine' | 'h3' | 'ltx' | 'rtx'
  textEncoderPreference: 'fast' | 'quality'
  turbo8Profile: 'stable' | 'balanced' | 'motion'
}
type RenderIntentValues = GenerationDefaults & {
  userLoras: Array<{ name: string; strength: number }>
  rtxModel: string
  livePreviewMode: 'auto' | 'standard' | 'h3-override'
  noDialogue: boolean
  naturalMovement: boolean
  clothingPolicy: 'wardrobe' | 'underwear' | 'unrestricted'
  seed: number
  seedLocked: boolean
}
type RenderSettingsPreset = { id: string; name: string; values: RenderIntentValues; createdAt: number; updatedAt: number }

/** A render engine the app can drive. ComfyUI keeps `comfyUrl` as its truth;
 *  mmh3 serves MiniMax H3 over HTTP and has a second instance for the fast tier. */

/**
 * The form fields of an mmh3 request, without the ones that carry nothing.
 * A field the renderer left empty is not a field: sending it would ask the
 * server for an empty value where it wants none.
 */
function mmh3Fields(fields: unknown): Record<string, Mmh3FieldValue> {
  const clean: Record<string, Mmh3FieldValue> = {}
  if (!fields || typeof fields !== 'object') return clean
  for (const [name, value] of Object.entries(fields as Record<string, unknown>)) {
    if (typeof value === 'number') { if (Number.isFinite(value)) clean[name] = value; continue }
    if (typeof value === 'string' && value.trim()) clean[name] = value.trim()
  }
  return clean
}

type AppSettings = {
  llmProvider: 'ollama' | 'lmstudio'
  comfyUrl: string
  ollamaUrl: string
  ollamaModel: string
  lmStudioUrl: string
  lmStudioModel: string
  modelRoot: string
  paths: Record<ModelKind, string>
  outputDirectory: string
  clipMasterOutputDirectory: string
  ffmpegPath: string
  uiScale: number
  theme: 'green' | 'blue' | 'comfy' | 'light'
  attentionBackend: 'automatic' | 'sol' | 'kitchen' | 'sage' | 'native'
  solAttnTau: number
  solCacheEnabled: boolean
  h3DiffusionPrecision: 'int8' | 'nvfp4'
  gpuRouting: GpuRoutingSettings
  h3ParallelAttentionEnabled: boolean
  experimentalLtxMsrEnabled: boolean
  blurNsfwLivePreviews: boolean
  queueDelaySeconds: number
  characterDetailReferencesEnabled: boolean
  renderSettingsPresets: RenderSettingsPreset[]
  generationDefaults: GenerationDefaults
  engines?: EngineConfig[]
  activeEngineId?: string
}

type LanStatus = { running: boolean; url?: string; desktopUrl?: string; port?: number; error?: string }
type RenderBenchmark = { jobId: string; hardwareKey: string; hardwareLabel: string; provider: 'minimax'; mode: string; turbo: string; attention: string; width: number; height: number; duration: number; steps: number; engineMs: number; measuredAt: number }
const ltxUpscaleRequiredNodes = ['VAEEncodeTiled', 'LatentUpscaleModelLoader', 'LTXVLatentUpsampler', 'VAEDecodeTiled', 'ImageFromBatch', 'RepeatImageBatch', 'ImageBatch']
const ltxNativeRequiredNodes = ['LTXVConditioning', 'LTXVEmptyLatentAudio', 'EmptyLTXVLatentVideo', 'LTXVDualCFGGuider', 'LTXVSeparateAVLatent', 'LTXVConcatAVLatent', 'LTXVLatentUpsampler', 'LTXVAudioVAEDecode', 'ManualSigmas', 'VAEDecodeTiled', 'CLIPTextEncode', 'KSamplerSelect', 'SamplerCustomAdvanced']
let lanToken = ''
let mobileCharacterLibrary: unknown[] = []
let lanServer: Server | null = null
let lanStatus: LanStatus = { running: false }

const modelKinds: ModelKind[] = MODEL_KINDS
const modelExtensions = new Set(['.safetensors', '.pt', '.pth', '.gguf', '.onnx'])
const mediaExtensions = new Set(['.mp4', '.webm', '.mov', '.mkv'])
const audioExtensions = new Set(['.flac', '.wav', '.mp3', '.ogg', '.m4a', '.aac', '.opus'])
const imageExtensions = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp'])
const selectedMediaExtensions = new Set([...mediaExtensions, ...audioExtensions, ...imageExtensions])

const mediaMimeTypes: Record<string, string> = {
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska', '.webm': 'video/webm',
  '.flac': 'audio/flac', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.opus': 'audio/opus',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.bmp': 'image/bmp',
}

async function localMediaResponse(filePath: string, request: Request) {
  const details = await stat(filePath)
  if (!details.isFile() || details.size === 0) return new Response('Media file is empty', { status: 404 })
  const size = details.size
  const range = request.headers.get('range')
  const etag = `W/"${size}-${Math.trunc(details.mtimeMs)}"`
  if (!range && request.headers.get('if-none-match') === etag) {
    return new Response(null, { status: 304, headers: { etag, 'cache-control': 'private, max-age=3600' } })
  }
  let start = 0
  let end = size - 1
  let status = 200
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(range.trim())
    if (!match) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } })
    if (match[1]) start = Number(match[1])
    if (match[2]) end = Number(match[2])
    if (!match[1] && match[2]) {
      const suffixLength = Math.min(size, Number(match[2]))
      start = size - suffixLength
      end = size - 1
    }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || end < start) {
      return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } })
    }
    end = Math.min(end, size - 1)
    status = 206
  }
  const headers = new Headers({
    'accept-ranges': 'bytes',
    'content-length': String(end - start + 1),
    'content-type': mediaMimeTypes[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
    'cache-control': 'private, max-age=3600',
    'content-disposition': 'inline',
    'last-modified': details.mtime.toUTCString(),
    'x-content-type-options': 'nosniff',
    etag,
  })
  if (status === 206) headers.set('content-range', `bytes ${start}-${end}/${size}`)
  if (request.method === 'HEAD') return new Response(null, { status, headers })
  const stream = createReadStream(filePath, { start, end })
  return new Response(Readable.toWeb(stream) as ReadableStream, { status, headers })
}

protocol.registerSchemesAsPrivileged([
  { scheme: 'minimax-media', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
])

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

function defaultSettings(): AppSettings {
  const root = join(app.getPath('documents'), 'ComfyUI', 'models')
  return {
    llmProvider: 'ollama',
    comfyUrl: 'http://127.0.0.1:8188',
    ollamaUrl: 'http://127.0.0.1:11434',
    ollamaModel: 'qwen3:latest',
    lmStudioUrl: 'http://127.0.0.1:1234/api/v1/',
    lmStudioModel: '',
    modelRoot: root,
    paths: Object.fromEntries(modelKinds.map((kind) => [kind, join(root, kind)])) as Record<ModelKind, string>,
    outputDirectory: join(app.getPath('documents'), 'ComfyUI', 'output'),
    clipMasterOutputDirectory: join(app.getPath('documents'), 'ComfyUI', 'output', 'video'),
    ffmpegPath: existsSync('C:\\FFMPEG\\bin\\ffmpeg.exe') ? 'C:\\FFMPEG\\bin\\ffmpeg.exe' : 'ffmpeg',
    uiScale: 100,
    theme: 'green',
    attentionBackend: 'automatic',
    solAttnTau: 1,
    solCacheEnabled: true,
    h3DiffusionPrecision: 'int8',
    gpuRouting: { preset: 'automatic', strategy: 'sequential', diffusion: 'auto', textEncoder: 'auto', videoVae: 'auto', audioVae: 'auto', previewVae: 'auto', allowOvercommit: false, preloadDiffusionDuringTextEncoding: false },
    h3ParallelAttentionEnabled: false,
    experimentalLtxMsrEnabled: false,
    blurNsfwLivePreviews: false,
    queueDelaySeconds: 0,
    characterDetailReferencesEnabled: false,
    renderSettingsPresets: [],
    generationDefaults: {
      resolution: '1344x768', duration: 5, turbo: 'off', steps: 30,
      sampler: 'res_multistep', scheduler: 'simple', experimentalSampling: false,
      refImageSize: 'match', livePreview: true, sigmaShiftMode: 'model', shiftVideo: 12, shiftAudio: 3, loraStrength: 1, upscaleMode: 'refine', textEncoderPreference: 'fast', turbo8Profile: 'balanced',
    },
    engines: defaultEngines('http://127.0.0.1:8188').engines,
    activeEngineId: 'comfy',
  }
}


function finalOllamaAnswer(value: string) {
  let answer = value.replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '').replace(/<analysis\b[^>]*>[\s\S]*?<\/analysis>/gi, '')
  const unclosedThink = answer.search(/<(?:think|analysis)\b[^>]*>/i)
  if (unclosedThink >= 0) answer = answer.slice(0, unclosedThink)
  return answer.replace(/<\/?(?:think|analysis)\b[^>]*>/gi, '').trim()
}

type LlmProvider = AppSettings['llmProvider']

function llmLabel(provider: LlmProvider) {
  return provider === 'lmstudio' ? 'LM Studio' : 'Ollama'
}

function lmStudioPath(url: string, path: string) {
  return lmStudioEndpoint(url, path)
}

function assertLocalLmStudioUrl(value: string) {
  let parsed: URL
  try { parsed = new URL(value) } catch { throw new Error('请输入有效的 LM Studio 服务器地址。') }
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (!['127.0.0.1', 'localhost', '::1'].includes(hostname)) throw new Error('LM Studio 仅限本机使用。请使用 localhost、127.0.0.1 或 ::1。')
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('LM Studio 必须使用 HTTP 或 HTTPS 地址。')
}

function assertLlmUrl(value: string, provider: LlmProvider) {
  let parsed: URL
  try { parsed = new URL(value) } catch { throw new Error(`请输入有效的 ${llmLabel(provider)} 服务器地址。`) }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error(`${llmLabel(provider)} 必须使用 HTTP 或 HTTPS 地址。`)
  if (provider === 'lmstudio') assertLocalLmStudioUrl(value)
}

async function llmFetch(url: string, path: string, provider: LlmProvider, init?: RequestInit, timeoutMs = 600_000, onStream?: (update: LlmStreamUpdate) => void) {
  assertLlmUrl(url, provider)
  const label = llmLabel(provider)
  let response: Response
  try {
    response = await fetch(provider === 'lmstudio' ? path : `${cleanUrl(url)}${path}`, { ...init, signal: init?.signal ?? AbortSignal.timeout(timeoutMs) })
  } catch (cause) {
    const timedOut = cause instanceof Error && (cause.name === 'TimeoutError' || cause.name === 'AbortError')
    if (timedOut) throw new Error(`${label} 未及时响应。请确认所选模型已加载后重试。`)
    throw new Error(`无法连接 ${cleanUrl(url)} 上的 ${label}。请${provider === 'ollama' ? '启动 Ollama' : '启动 LM Studio 本地服务器'}，检查服务器地址后重试。`)
  }
  if (!response.ok) {
    const body = await response.text().catch(() => '')
    let detail = body.trim()
    try {
      const parsed = JSON.parse(body) as { error?: string | { message?: string }; message?: string }
      detail = typeof parsed.error === 'string' ? parsed.error : parsed.error?.message ?? parsed.message ?? detail
    } catch { /* Keep a non-JSON provider response as the detail. */ }
    if (response.status === 404 && /model/i.test(detail)) throw new Error(`${detail.replace(/\s+/g, ' ')} 请在设置中刷新模型列表，并选择一个已安装的模型。`)
    throw new Error(`${label} 返回了 ${response.status}${detail ? `：${detail.replace(/\s+/g, ' ').slice(0, 500)}` : '。'}`)
  }
  if (onStream) {
    if (!response.body) throw new Error(`${label} 未返回响应流。`)
    const result = await readLlmStream(response.body, provider, onStream)
    return provider === 'lmstudio' ? { choices: [{ message: { content: result.content } }] } : { message: { content: result.content }, response: result.content }
  }
  const contentType = response.headers.get('content-type') ?? ''
  return contentType.includes('application/json') ? response.json() : response.text()
}

async function listLlmModels(url: string, provider: LlmProvider) {
  if (provider === 'lmstudio') {
    const result = await llmFetch(url, lmStudioPath(url, '/models'), provider, undefined, 10_000)
    return parseLmStudioModels(result)
  }
  const data = await llmFetch(url, '/api/tags', provider, undefined, 10_000) as { models?: Array<{ name: string; size?: number; remote_model?: string; details?: { family?: string; parameter_size?: string } }> }
  return (data.models ?? []).map((model) => ({ name: model.name, size: model.size ?? 0, family: model.details?.family ?? '', parameterSize: model.details?.parameter_size ?? '', local: !model.remote_model && model.size !== 342 }))
}

async function generateWithLlm(url: string, model: string, prompt: string, provider: LlmProvider, onStream?: (update: LlmStreamUpdate) => void) {
  if (provider === 'lmstudio') {
    const data = await llmFetch(url, lmStudioPath(url, '/chat/completions'), provider, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], stream: Boolean(onStream), temperature: 0.65, max_tokens: 1800 }) }, 600_000, onStream) as { choices?: Array<{ message?: { content?: string } }>; error?: { message?: string } | string }
    const answer = finalOllamaAnswer(data.choices?.[0]?.message?.content ?? '')
    if (!answer) throw new Error(typeof data.error === 'string' ? data.error : data.error?.message || 'LM Studio 返回了空响应。')
    return answer
  }
  const data = await llmFetch(url, '/api/generate', provider, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, prompt, stream: Boolean(onStream), keep_alive: '10m', ...(!onStream ? { think: false } : {}), options: { temperature: 0.65, num_predict: 1200 } }) }, 600_000, onStream) as { response?: string; error?: string }
  const answer = data.response ? finalOllamaAnswer(data.response) : ''
  if (!answer) throw new Error(data.error || 'Ollama 返回了空响应。')
  return answer
}

function settingsPath() {
  return join(app.getPath('userData'), 'settings.json')
}

function renderBenchmarksPath() {
  return join(app.getPath('userData'), 'render-benchmarks.json')
}

function validRenderBenchmark(value: unknown): value is RenderBenchmark {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return item.provider === 'minimax'
    && typeof item.jobId === 'string' && typeof item.hardwareKey === 'string' && typeof item.hardwareLabel === 'string'
    && typeof item.mode === 'string' && typeof item.turbo === 'string' && typeof item.attention === 'string'
    && ['width', 'height', 'duration', 'steps', 'engineMs', 'measuredAt'].every((key) => Number.isFinite(Number(item[key])) && Number(item[key]) > 0)
}

async function loadRenderBenchmarks(): Promise<RenderBenchmark[]> {
  try {
    const stored = JSON.parse(await readFile(renderBenchmarksPath(), 'utf8'))
    return Array.isArray(stored) ? stored.filter(validRenderBenchmark).slice(0, 180) : []
  } catch { return [] }
}

async function saveRenderBenchmarks(value: unknown): Promise<RenderBenchmark[]> {
  const benchmarks = Array.isArray(value) ? value.filter(validRenderBenchmark).sort((a, b) => b.measuredAt - a.measuredAt).slice(0, 180) : []
  await writeAtomicFile(renderBenchmarksPath(), `${JSON.stringify(benchmarks, null, 2)}\n`)
  return benchmarks
}

function lanTokenPath() {
  return join(app.getPath('userData'), 'lan-access-token.txt')
}

function legacyUserDataPaths() {
  const appData = app.getPath('appData')
  const current = normalize(app.getPath('userData')).toLowerCase()
  return ['minimax-desktop', 'MiniMax Studio', 'MiniMax H3 Studio']
    .map((name) => join(appData, name))
    .filter((path) => normalize(path).toLowerCase() !== current)
}

function legacyMigrationMarkerPath() {
  return join(app.getPath('userData'), 'migrated-from-minimax-studio-v1.json')
}

/** Pre-rename profile directories: the DavAi rename changed Electron's app-data path again. */
function rebrandUserDataPaths() {
  const appData = app.getPath('appData')
  const current = normalize(app.getPath('userData')).toLowerCase()
  return ['Oyama AI Video Studio', 'oyama-ai-video-studio']
    .map((name) => join(appData, name))
    .filter((path) => normalize(path).toLowerCase() !== current)
}

function rebrandMigrationMarkerPath() {
  return join(app.getPath('userData'), 'migrated-from-oyama-rebrand-v1.json')
}

function pendingBrowserStorageMigrationPath() {
  return join(app.getPath('userData'), 'pending-minimax-browser-storage-migration-v1.json')
}

/**
 * A rename changes Electron's app-data directory.  Carry the complete old
 * profile forward once so settings, intents, local projects, media references,
 * LAN pairing, and downloaded tools all stay available after the upgrade.
 */
const legacyBrowserStateEntries = new Set(['Local Storage', 'IndexedDB', 'Session Storage', 'SharedStorage', 'Preferences'])

async function migrateUserDataProfile(legacyCandidates: string[], markerPath: string, options: { force?: boolean; browserStorageRestored?: boolean; browserStorageBackupPath?: string; includeBrowserState?: boolean } = {}): Promise<boolean> {
  if (!options.force && existsSync(markerPath)) return false
  const legacy = legacyCandidates.find((path) => existsSync(path))
  if (!legacy) return false

  const destination = app.getPath('userData')
  await mkdir(destination, { recursive: true })
  // Never replace data written by earlier runs of this app: this makes the
  // migration safe to retry and preserves any changes made after it.
  // Chromium's Local Storage is handled as one directory before session startup.
  await cp(legacy, destination, { recursive: true, force: false, errorOnExist: false, filter: (path) => basename(path) !== 'LOCK' && basename(path) !== 'Local Storage' && !(options.includeBrowserState !== true && legacyBrowserStateEntries.has(basename(path))) })
  let browserStorageMigrated = options.browserStorageRestored === true || !existsSync(join(legacy, 'Local Storage'))
  let browserStorageBackupPath = options.browserStorageBackupPath
  try {
    const marker = JSON.parse(await readFile(markerPath, 'utf8')) as { browserStorageMigrated?: unknown; browserStorageBackupPath?: unknown }
    browserStorageMigrated ||= marker.browserStorageMigrated === true
    if (!browserStorageBackupPath && typeof marker.browserStorageBackupPath === 'string') browserStorageBackupPath = marker.browserStorageBackupPath
  } catch { /* First import has no marker yet. */ }
  await writeAtomicFile(markerPath, `${JSON.stringify({ source: legacy, migratedAt: new Date().toISOString(), browserStorageMigrated, browserStorageBackupPath }, null, 2)}\n`)
  return true
}

async function migrateLegacyUserData(options: { force?: boolean; browserStorageRestored?: boolean; browserStorageBackupPath?: string } = {}) {
  // The pre-rename Oyama profile is strictly newer than the MiniMax sources,
  // so import it first — Chromium browser state included, because it is the
  // same app's storage under a renamed directory — and skip the older
  // MiniMax sources entirely whenever it is present.
  const rebranded = await migrateUserDataProfile(rebrandUserDataPaths(), rebrandMigrationMarkerPath(), { ...options, includeBrowserState: true })
  if (rebranded) return
  await migrateUserDataProfile(legacyUserDataPaths(), legacyMigrationMarkerPath(), options)
}

function isJsonObject(value: string) {
  try { const parsed: unknown = JSON.parse(value); return !!parsed && typeof parsed === 'object' && !Array.isArray(parsed) }
  catch { return false }
}

async function generatePromptCompletion(url: string, model: string, context: string, provider: LlmProvider) {
  const request = buildPromptCompletionRequest(provider, model, context)
  if (provider === 'lmstudio') {
    const data = await llmFetch(url, lmStudioPath(url, request.path), provider, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request.body) }, 20_000) as { choices?: Array<{ message?: { content?: string } }> }
    return finalOllamaAnswer(data.choices?.[0]?.message?.content ?? '').trim().slice(0, 320)
  }
  const data = await llmFetch(url, request.path, provider, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request.body) }, 20_000) as { response?: string }
  return finalOllamaAnswer(data.response ?? '').trim().slice(0, 320)
}

async function legacyMigrationStatus() {
  let migratedAt: string | undefined
  let browserStorageMigrated = false
  try {
    const marker = JSON.parse(await readFile(legacyMigrationMarkerPath(), 'utf8')) as { migratedAt?: unknown; browserStorageMigrated?: unknown }
    if (typeof marker.migratedAt === 'string') migratedAt = marker.migratedAt
    browserStorageMigrated = marker.browserStorageMigrated === true
  } catch { /* No completed migration marker yet. */ }
  let repairError: string | undefined
  try {
    const pending = JSON.parse(await readFile(pendingBrowserStorageMigrationPath(), 'utf8')) as { error?: unknown }
    if (typeof pending.error === 'string') repairError = pending.error
  } catch { /* No pending repair or previous failure. */ }
  return { available: legacyUserDataPaths().some((path) => existsSync(path)), migrated: Boolean(migratedAt), migratedAt, needsBrowserStorageRepair: Boolean(migratedAt) && !browserStorageMigrated, repairError }
}

async function saveLanToken(token: string) {
  await writeAtomicFile(lanTokenPath(), token)
}

async function loadLanToken() {
  try {
    const stored = (await readFile(lanTokenPath(), 'utf8')).trim()
    if (/^[a-f0-9]{32}$/i.test(stored)) return stored
  } catch { /* Create the persistent token on first launch. */ }
  const created = randomUUID().replace(/-/g, '')
  await saveLanToken(created)
  return created
}

/** The persisted theme, remembered so windows can be created with the right
 *  native chrome in one step (no green flash before the async re-theme). */
let cachedShellTheme: AppSettings['theme'] = 'green'

async function loadSettings(): Promise<AppSettings> {
  try {
    const raw = JSON.parse(await readFile(settingsPath(), 'utf8')) as Partial<AppSettings>
    const defaults = defaultSettings()
    const generationDefaults = { ...defaults.generationDefaults, ...raw.generationDefaults }
    generationDefaults.steps = Math.max(4, Math.min(30, Number(generationDefaults.steps) || 30))
    generationDefaults.textEncoderPreference = raw.generationDefaults?.textEncoderPreference === 'quality' ? 'quality' : 'fast'
    generationDefaults.turbo8Profile = raw.generationDefaults?.turbo8Profile === 'stable' || raw.generationDefaults?.turbo8Profile === 'motion' ? raw.generationDefaults.turbo8Profile : 'balanced'
    const uiScale = Math.max(75, Math.min(150, Number(raw.uiScale) || defaults.uiScale))
    const renderIntentDefaults: RenderIntentValues = { ...generationDefaults, userLoras: [], rtxModel: '', livePreviewMode: 'auto', noDialogue: true, naturalMovement: true, clothingPolicy: 'wardrobe', seed: 0, seedLocked: true }
    const renderSettingsPresets = Array.isArray(raw.renderSettingsPresets) ? raw.renderSettingsPresets.filter((preset) => preset && typeof preset.name === 'string' && preset.name.trim()).slice(0, 30).map((preset) => {
      const rawValues = preset.values && typeof preset.values === 'object' ? preset.values as Record<string, unknown> : {}
      const userLoras = Array.isArray(rawValues.userLoras) ? rawValues.userLoras.reduce<Array<{ name: string; strength: number }>>((items, item) => {
        if (!item || typeof item !== 'object' || typeof (item as { name?: unknown }).name !== 'string') return items
        const lora = item as { name: string; strength?: unknown }
        items.push({ name: lora.name, strength: Number.isFinite(Number(lora.strength)) ? Number(lora.strength) : 1 })
        return items
      }, []).slice(0, 3) : []
      const values: RenderIntentValues = { ...renderIntentDefaults, ...(rawValues as Partial<RenderIntentValues>), userLoras, rtxModel: typeof rawValues.rtxModel === 'string' ? rawValues.rtxModel : '', livePreviewMode: rawValues.livePreviewMode === 'h3-override' || rawValues.livePreviewMode === 'standard' ? rawValues.livePreviewMode : 'auto', noDialogue: rawValues.noDialogue !== false, naturalMovement: rawValues.naturalMovement !== false, clothingPolicy: rawValues.clothingPolicy === 'underwear' || rawValues.clothingPolicy === 'unrestricted' ? rawValues.clothingPolicy : 'wardrobe', seed: Math.max(0, Math.min(999999999999, Math.floor(Number(rawValues.seed) || 0))), seedLocked: rawValues.seedLocked !== false }
      return { id: typeof preset.id === 'string' ? preset.id : randomUUID(), name: preset.name.trim().slice(0, 60), values, createdAt: Number(preset.createdAt) || Date.now(), updatedAt: Number(preset.updatedAt) || Date.now() }
    }) : []
    const attentionBackend = raw.attentionBackend === 'sol' || raw.attentionBackend === 'kitchen' || raw.attentionBackend === 'sage' || raw.attentionBackend === 'native' ? raw.attentionBackend : 'automatic'
    const solAttnTau = Math.max(-1000, Math.min(10, Number(raw.solAttnTau) || 1))
    const outputDirectory = typeof raw.outputDirectory === 'string' && raw.outputDirectory.trim() ? raw.outputDirectory.trim() : defaults.outputDirectory
    const comfyUrl = typeof raw.comfyUrl === 'string' && raw.comfyUrl.trim() ? raw.comfyUrl.trim() : defaults.comfyUrl
    const engines = defaultEngines(comfyUrl, raw.engines, raw.activeEngineId)
    const clipMasterOutputDirectory = typeof raw.clipMasterOutputDirectory === 'string' && raw.clipMasterOutputDirectory.trim() ? raw.clipMasterOutputDirectory.trim() : join(outputDirectory, 'video')
    const rawRouting = raw.gpuRouting
    const validDevice = (value: unknown): GpuRouteDevice => typeof value === 'string' && (value === 'auto' || value === 'cpu' || /^gpu:\d+$/.test(value)) ? value as GpuRouteDevice : 'auto'
    const gpuRouting: GpuRoutingSettings = { ...defaults.gpuRouting, ...rawRouting, preset: rawRouting?.preset === 'single' || rawRouting?.preset === 'split' || rawRouting?.preset === 'custom' ? rawRouting.preset : 'automatic', strategy: rawRouting?.strategy === 'resident' || rawRouting?.strategy === 'cpu-fallback' ? rawRouting.strategy : 'sequential', diffusion: validDevice(rawRouting?.diffusion), textEncoder: validDevice(rawRouting?.textEncoder), videoVae: validDevice(rawRouting?.videoVae), audioVae: validDevice(rawRouting?.audioVae), previewVae: validDevice(rawRouting?.previewVae), allowOvercommit: rawRouting?.allowOvercommit === true, preloadDiffusionDuringTextEncoding: rawRouting?.preloadDiffusionDuringTextEncoding === true }
    const theme: AppSettings['theme'] = raw.theme === 'blue' || raw.theme === 'comfy' || raw.theme === 'light' ? raw.theme : 'green'
    // Remember the theme for the synchronous window-creation path (popouts).
    cachedShellTheme = theme
    return { ...defaults, ...raw, outputDirectory, clipMasterOutputDirectory, comfyUrl, engines: engines.engines, activeEngineId: engines.activeEngineId, uiScale, theme, attentionBackend, solAttnTau, solCacheEnabled: raw.solCacheEnabled !== false, h3DiffusionPrecision: raw.h3DiffusionPrecision === 'nvfp4' ? 'nvfp4' : 'int8', gpuRouting, h3ParallelAttentionEnabled: raw.h3ParallelAttentionEnabled === true, queueDelaySeconds: Math.max(0, Math.min(600, Number(raw.queueDelaySeconds) || 0)), experimentalLtxMsrEnabled: raw.experimentalLtxMsrEnabled === true, blurNsfwLivePreviews: raw.blurNsfwLivePreviews === true, llmProvider: raw.llmProvider === 'lmstudio' ? 'lmstudio' : 'ollama', characterDetailReferencesEnabled: raw.characterDetailReferencesEnabled === true, renderSettingsPresets, paths: { ...defaults.paths, ...raw.paths }, generationDefaults }
  } catch {
    // A settings file that cannot be read still has to yield the two engines.
    const defaults = defaultSettings()
    return { ...defaults, ...defaultEngines(defaults.comfyUrl) }
  }
}

async function saveSettings(settings: AppSettings) {
  // One write, one truth: the ComfyUI entry mirrors comfyUrl, so the two can
  // never disagree on disk.
  const normalized: AppSettings = { ...settings, ...defaultEngines(settings.comfyUrl, settings.engines, settings.activeEngineId) }
  await writeAtomicFile(settingsPath(), `${JSON.stringify(normalized, null, 2)}\n`)
  return normalized
}

function factoryResetMarkerPath() { return join(app.getPath('userData'), 'pending-factory-reset.json') }
async function factoryResetSettings(confirmation: unknown) {
  if (confirmation !== 'Reset') throw new Error('请准确输入 Reset 以确认恢复出厂设置。')
  await writeAtomicFile(factoryResetMarkerPath(), JSON.stringify({ requestedAt: Date.now() }))
  // Apply before any window opens on the next launch so a second editor or
  // autosave cannot restore the cleared projects from stale in-memory state.
  setTimeout(() => { app.relaunch(); app.exit(0) }, 300)
}

async function scanDirectory(root: string, kind: ModelKind) {
  const results: ModelFile[] = []
  if (!root || !existsSync(root)) return results
  const pending = [normalize(root)]
  while (pending.length) {
    const current = pending.pop()!
    let entries
    try {
      entries = await readdir(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const fullPath = join(current, entry.name)
      if (entry.isDirectory()) {
        if (!entry.name.startsWith('.')) pending.push(fullPath)
      } else if (entry.isFile() && modelExtensions.has(extname(entry.name).toLowerCase())) {
        try {
          const info = await stat(fullPath)
          results.push({ name: entry.name, path: fullPath, kind, bytes: info.size })
        } catch { /* Skip one unreadable entry instead of losing the full scan. */ }
      }
    }
  }
  return results
}

// The engine that renders the video owns the model files. When ComfyUI runs on
// another machine, a local folder scan cannot see them, so the model list would
// report every component as missing. Ask the engine which files it has.
async function listComfyServerModels(url: string) {
  const discovered: Array<{ name: string; kind: ModelKind }> = []
  await Promise.all(modelKinds.map(async (kind) => {
    try {
      const listed = await comfyFetch(url, `/models/${kind}`, { signal: AbortSignal.timeout(15_000) })
      if (!Array.isArray(listed)) return
      listed.forEach((name) => { if (typeof name === 'string' && name.trim()) discovered.push({ name, kind }) })
    } catch {
      // One unavailable folder must not hide the rest of the engine inventory.
    }
  }))
  return discovered
}

/** The local model folders plus the files the connected engine reports. */
async function collectModelInventory(settings: AppSettings): Promise<ModelFile[]> {
  const groups = await Promise.all(modelKinds.map((kind) => scanDirectory(settings.paths?.[kind], kind)))
  let serverModels: Array<{ name: string; kind: ModelKind }> = []
  try {
    serverModels = await listComfyServerModels(settings.comfyUrl)
  } catch {
    // An unreachable engine keeps the local inventory instead of emptying it.
  }
  return mergeModelInventory(groups.flat(), serverModels)
}

async function findLatestMedia(root: string, since: number, kind: 'video' | 'audio' = 'video') {
  if (!root || !existsSync(root)) return null
  const pending = [normalize(root)]
  let latest: { path: string; modified: number } | null = null
  while (pending.length) {
    const current = pending.pop()!
    let entries
    try {
      entries = await readdir(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const fullPath = join(current, entry.name)
      if (entry.isDirectory()) pending.push(fullPath)
      else if (entry.isFile() && (kind === 'audio' ? audioExtensions : mediaExtensions).has(extname(entry.name).toLowerCase())) {
        const info = await stat(fullPath)
        if (info.mtimeMs >= since - 5000 && (!latest || info.mtimeMs > latest.modified)) latest = { path: fullPath, modified: info.mtimeMs }
      }
    }
  }
  return latest?.path ?? null
}

function resolveComfyOutput(outputDirectory: string, file: { filename?: unknown; subfolder?: unknown; type?: unknown }) {
  if (file.type && file.type !== 'output') return null
  if (typeof file.filename !== 'string' || !file.filename || typeof file.subfolder !== 'undefined' && typeof file.subfolder !== 'string') return null
  const root = resolve(outputDirectory)
  const candidate = resolve(root, file.subfolder ?? '', file.filename)
  const pathInsideOutput = isPathInsideRoot(root, candidate, process.platform)
  return pathInsideOutput && existsSync(candidate) ? candidate : null
}

function cleanUrl(url: string) {
  // The engine base URL may carry an `engineToken` query parameter (the token
  // gateway in front of a remote engine). The query never belongs in a joined
  // request path or an origin comparison, so it is stripped at the same choke
  // point; requests that need it read it back with engineTokenOf.
  return url.trim().replace(/\?.*$/, '').replace(/\/+$/, '')
}

/** The engine access token carried in the base URL query, if any. */
function engineTokenOf(url: string): string | undefined {
  try {
    const token = new URL(url.trim()).searchParams.get('engineToken')?.trim()
    return token || undefined
  } catch { return undefined }
}

function engineAuthHeaders(url: string): Record<string, string> {
  const token = engineTokenOf(url)
  return token ? { 'x-engine-token': token } : {}
}

async function comfyFetch(url: string, path: string, init?: RequestInit) {
  const response = await fetch(`${cleanUrl(url)}${path}`, { ...init, headers: { ...engineAuthHeaders(url), ...init?.headers } })
  if (!response.ok) {
    const body = await response.text().catch(() => '')
    let message = body
    try {
      const parsed = JSON.parse(body) as { error?: { message?: string } | string; node_errors?: Record<string, { errors?: Array<{ message?: string; details?: string }> }> }
      const promptError = typeof parsed.error === 'string' ? parsed.error : parsed.error?.message
      const nodeError = Object.entries(parsed.node_errors ?? {}).flatMap(([nodeId, value]) => (value.errors ?? []).map(error => `节点 ${nodeId}：${error.message ?? error.details ?? '无效输入'}`))[0]
      message = [promptError, nodeError].filter(Boolean).join(' · ')
    } catch { /* Preserve non-JSON server errors verbatim. */ }
    throw new Error(message || `ComfyUI 返回了 ${response.status}`)
  }
  const contentType = response.headers.get('content-type') ?? ''
  return contentType.includes('application/json') ? response.json() : response.text()
}

function lanAddress() {
  const candidates = Object.entries(networkInterfaces()).flatMap(([name, entries]) => (entries ?? [])
    .filter((entry) => entry.family === 'IPv4' && !entry.internal)
    .map((entry) => {
      const privateAddress = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(entry.address)
      const preferredAdapter = /wi-?fi|wireless|ethernet/i.test(name)
      const virtualAdapter = /virtual|vethernet|wsl|docker|vmware|vpn|tailscale|hamachi/i.test(name)
      return { address: entry.address, score: (privateAddress ? 4 : 0) + (preferredAdapter ? 2 : 0) - (virtualAdapter ? 5 : 0) }
    }))
  return candidates.sort((left, right) => right.score - left.score)[0]?.address ?? '127.0.0.1'
}

function sendJson(response: ServerResponse, status: number, value: unknown) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  response.end(JSON.stringify(value))
}

function comfyChoices(info: Record<string, unknown>, node: string, field: string) {
  const definition = info[node] as { input?: { required?: Record<string, unknown[]> } } | undefined
  const values = definition?.input?.required?.[field]?.[0]
  return Array.isArray(values) ? values.filter((value): value is string => typeof value === 'string') : []
}

function streamLanEvents(request: IncomingMessage, response: ServerResponse, search: URLSearchParams, comfyUrl: string) {
  const clientId = search.get('clientId') ?? ''
  if (!/^[a-f0-9-]{16,64}$/i.test(clientId)) return sendJson(response, 400, { error: '需要有效的预览客户端 ID。' })
  response.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' })
  response.write(': connected\n\n')
  const address = new URL(cleanUrl(comfyUrl))
  address.protocol = address.protocol === 'https:' ? 'wss:' : 'ws:'
  address.pathname = `${address.pathname.replace(/\/$/, '')}/ws`
  address.search = new URLSearchParams({ clientId }).toString()
  const socket = new WebSocket(address, { headers: engineAuthHeaders(comfyUrl) })
  const send = (value: unknown) => { if (!response.destroyed) response.write(`data: ${JSON.stringify(value)}\n\n`) }
  socket.on('open', () => send({ type: 'stream_ready', data: {} }))
  socket.on('message', (data, binary) => {
    if (!binary) {
      try { send(JSON.parse(data.toString())) } catch { /* Ignore malformed ComfyUI status messages. */ }
      return
    }
    const buffer = Buffer.from(data as Buffer)
    if (buffer.length <= 8 || buffer.readUInt32BE(0) !== 1) return
    const animatedH3Frame = buffer.length > 32 && buffer.readUInt32BE(4) === 1 && buffer.readUInt32BE(8) === 1 && buffer.readUInt16BE(32) === 0xffd8
    const imageOffset = animatedH3Frame ? 32 : 8
    const mime = !animatedH3Frame && buffer.readUInt32BE(4) === 2 ? 'image/png' : 'image/jpeg'
    send({ type: 'preview', data: { image: `data:${mime};base64,${buffer.subarray(imageOffset).toString('base64')}` } })
  })
  socket.on('error', (error) => send({ type: 'preview_error', data: { message: error.message } }))
  const heartbeat = setInterval(() => { if (!response.destroyed) response.write(': keepalive\n\n') }, 15_000)
  request.once('close', () => { clearInterval(heartbeat); socket.close() })
}

async function readJson(request: IncomingMessage, maximumBytes = 36_000_000) {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of request) {
    const buffer = Buffer.from(chunk)
    total += buffer.length
    if (total > maximumBytes) throw new Error('请求过大。')
    chunks.push(buffer)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>
}

function historyOutput(history: Record<string, unknown>, promptId: string, kind: 'video' | 'image' = 'video') {
  const entry = history[promptId] as { outputs?: Record<string, unknown> } | undefined
  const files: Array<{ filename: string; subfolder?: string; type?: string }> = []
  const visit = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(visit)
    if (!value || typeof value !== 'object') return
    const item = value as Record<string, unknown>
    if (typeof item.filename === 'string') files.push({ filename: item.filename, subfolder: typeof item.subfolder === 'string' ? item.subfolder : undefined, type: typeof item.type === 'string' ? item.type : undefined })
    Object.values(item).forEach(visit)
  }
  if (entry?.outputs?.['84']) visit(entry.outputs['84'])
  else if (entry?.outputs?.['70']) visit(entry.outputs['70'])
  else if (entry?.outputs) visit(entry.outputs)
  return files.find((file) => kind === 'image' ? /\.(png|jpe?g|webp)$/i.test(file.filename) : /\.(mp4|webm|mov|mkv)$/i.test(file.filename))
}

async function proxyLanMedia(request: IncomingMessage, response: ServerResponse, search: URLSearchParams) {
  const filename = search.get('filename') ?? ''
  if (!filename || filename.includes('/') || filename.includes('\\')) return sendJson(response, 400, { error: '无效的输出文件名。' })
  const settings = await loadSettings()
  const query = new URLSearchParams({ filename, subfolder: search.get('subfolder') ?? '', type: search.get('type') ?? 'output' })
  const upstream = await fetch(`${cleanUrl(settings.comfyUrl)}/view?${query}`, { headers: { ...engineAuthHeaders(settings.comfyUrl), ...(typeof request.headers.range === 'string' ? { Range: request.headers.range } : {}) } })
  if (!upstream.ok || !upstream.body) return sendJson(response, upstream.status, { error: '生成的视频不可用。' })
  const headers: Record<string, string> = { 'content-type': upstream.headers.get('content-type') ?? 'video/mp4', 'accept-ranges': upstream.headers.get('accept-ranges') ?? 'bytes' }
  const length = upstream.headers.get('content-length')
  if (length) headers['content-length'] = length
  const contentRange = upstream.headers.get('content-range')
  if (contentRange) headers['content-range'] = contentRange
  if (search.get('download') === '1') headers['content-disposition'] = `attachment; filename="${basename(filename)}"`
  response.writeHead(upstream.status, headers)
  Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]).pipe(response)
}

async function handleLanRequest(request: IncomingMessage, response: ServerResponse) {
  try {
    const url = new URL(request.url ?? '/', 'http://minimax.local')
    if (url.pathname.startsWith('/api/lan/')) {
      const token = request.headers['x-minimax-token'] ?? url.searchParams.get('token')
      if (token !== lanToken) return sendJson(response, 401, { error: '此 LAN 链接已失效，请重新打开当前的共享面板。' })
      const settings = await loadSettings()
      if (url.pathname === '/api/lan/bootstrap' && request.method === 'GET') {
        const inventory = await collectModelInventory(settings)
        const started = Date.now()
        try {
          await comfyFetch(settings.comfyUrl, '/system_stats')
          const info = await comfyFetch(settings.comfyUrl, '/object_info').catch(() => ({})) as Record<string, unknown>
          const upscalers = comfyChoices(info, 'UpscaleModelLoader', 'model_name')
          const latentUpscalers = comfyChoices(info, 'LatentUpscaleModelLoader', 'model_name')
          const vaes = comfyChoices(info, 'VAELoader', 'vae_name')
          const ltxUpscaleMissing = ltxUpscaleRequiredNodes.filter((node) => !info[node])
          const ltxNativeMissing = ltxNativeRequiredNodes.filter((node) => !info[node])
          const llmProvider = settings.llmProvider ?? 'ollama'
          const llmUrl = llmProvider === 'lmstudio' ? settings.lmStudioUrl : settings.ollamaUrl
          const llmModel = llmProvider === 'lmstudio' ? settings.lmStudioModel : settings.ollamaModel
          const llmModels = await listLlmModels(llmUrl, llmProvider).catch(() => [])
          return sendJson(response, 200, { connected: true, latencyMs: Date.now() - started, models: inventory, upscalers, ltxModel: latentUpscalers.find((name) => /ltx-2\.5.*spatial.*x2/i.test(name)) ?? '', ltxVae: vaes.find((name) => /ltx-2\.5.*video.*vae/i.test(name)) ?? '', ltxUpscaleReady: ltxUpscaleMissing.length === 0, ltxUpscaleMissing, ltxNativeReady: ltxNativeMissing.length === 0, ltxNativeMissing, ollamaModels: llmModels.map((item) => item.name), ollamaModel: llmModel, llmProvider, llmModels: llmModels.map((item) => item.name), llmModel })
        } catch (error) {
          return sendJson(response, 200, { connected: false, latencyMs: Date.now() - started, models: inventory, error: error instanceof Error ? error.message : String(error) })
        }
      }
      if (url.pathname === '/api/lan/characters' && request.method === 'GET') return sendJson(response, 200, { characters: mobileCharacterLibrary })
      if (url.pathname === '/api/lan/appearance' && request.method === 'GET') return sendJson(response, 200, { theme: settings.theme })
      if (url.pathname === '/api/lan/upload' && request.method === 'POST') {
        const body = await readJson(request)
        const data = typeof body.data === 'string' ? body.data : ''
        if (!data.startsWith('data:image/png;base64,') || data.length > 35_000_000) return sendJson(response, 400, { error: '无效的预处理图片。' })
        const form = new FormData()
        form.append('image', new Blob([Buffer.from(data.split(',')[1], 'base64')], { type: 'image/png' }), `mobile-frame-${randomUUID()}.png`)
        form.append('type', 'input'); form.append('subfolder', 'minimax-mobile')
        return sendJson(response, 200, await comfyFetch(settings.comfyUrl, '/upload/image', { method: 'POST', body: form }))
      }
      if (url.pathname === '/api/lan/upload-media' && request.method === 'POST') {
        const body = await readJson(request, 180_000_000)
        const data = typeof body.data === 'string' ? body.data : ''
        const name = typeof body.name === 'string' ? basename(body.name).replace(/[^a-z0-9._-]/gi, '_') : ''
        const match = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,(.+)$/is.exec(data)
        if (!match || !name || data.length > 175_000_000) return sendJson(response, 400, { error: '无效的参考素材。' })
        const allowed = /^(image\/(png|jpeg|webp)|video\/(mp4|webm|quicktime)|audio\/(mpeg|wav|x-wav|ogg|mp4))$/i
        if (!allowed.test(match[1])) return sendJson(response, 400, { error: '不支持的参考素材类型。' })
        const form = new FormData()
        form.append('image', new Blob([Buffer.from(match[2], 'base64')], { type: match[1] }), name)
        form.append('type', 'input'); form.append('subfolder', 'minimax-mobile-references'); form.append('overwrite', 'true')
        return sendJson(response, 200, await comfyFetch(settings.comfyUrl, '/upload/image', { method: 'POST', body: form }))
      }
      if (url.pathname === '/api/lan/prompt' && request.method === 'POST') {
        const body = await readJson(request, 5_000_000)
        if (!body.prompt || typeof body.prompt !== 'object') return sendJson(response, 400, { error: '需要提供 ComfyUI 工作流。' })
        const clientId = typeof body.clientId === 'string' && /^[a-f0-9-]{16,64}$/i.test(body.clientId) ? body.clientId : randomUUID()
        const result = await comfyFetch(settings.comfyUrl, '/prompt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: body.prompt, client_id: clientId }) })
        return sendJson(response, 200, result)
      }
      if (url.pathname === '/api/lan/events' && request.method === 'GET') return streamLanEvents(request, response, url.searchParams, settings.comfyUrl)
      if (url.pathname === '/api/lan/ollama' && request.method === 'POST') {
        const body = await readJson(request, 80_000)
        const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
        if (!prompt || prompt.length > 50_000) return sendJson(response, 400, { error: '提示词助手请求无效或过长，请缩短后重试。' })
        const provider = settings.llmProvider ?? 'ollama'
        const llmUrl = provider === 'lmstudio' ? settings.lmStudioUrl : settings.ollamaUrl
        const llmModel = provider === 'lmstudio' ? settings.lmStudioModel : settings.ollamaModel
        if (!llmModel) return sendJson(response, 503, { error: `未选择 ${provider === 'lmstudio' ? 'LM Studio' : 'Ollama'} 模型。` })
        const answer = await generateWithLlm(llmUrl, llmModel, prompt, provider)
        return sendJson(response, 200, { response: answer })
      }
      if (url.pathname === '/api/lan/cancel' && request.method === 'POST') {
        const body = await readJson(request, 10_000)
        const promptId = typeof body.promptId === 'string' ? body.promptId : ''
        if (!promptId) return sendJson(response, 400, { error: '需要提供提示词 ID。' })
        const result = await cancelComfyPrompt(promptId, (path, init) => fetch(`${cleanUrl(settings.comfyUrl)}${path}`, { ...init, headers: { ...engineAuthHeaders(settings.comfyUrl), ...init?.headers }, signal: AbortSignal.timeout(10_000) }))
        return sendJson(response, 200, result)
      }
      if (url.pathname.startsWith('/api/lan/history/') && request.method === 'GET') {
        const promptId = decodeURIComponent(url.pathname.slice('/api/lan/history/'.length))
        const history = await comfyFetch(settings.comfyUrl, `/history/${encodeURIComponent(promptId)}`) as Record<string, unknown>
        const output = historyOutput(history, promptId, url.searchParams.get('kind') === 'image' ? 'image' : 'video')
        const entry = history[promptId] as { status?: { status_str?: string } } | undefined
        return sendJson(response, 200, { finished: Boolean(entry), error: entry?.status?.status_str === 'error' ? 'ComfyUI 报告了执行错误。请在桌面端控制台查看失败的节点。' : undefined, output })
      }
      if (url.pathname === '/api/lan/media' && request.method === 'GET') return proxyLanMedia(request, response, url.searchParams)
      return sendJson(response, 404, { error: '未知的移动端 API 路由。' })
    }

    const distRoot = normalize(join(__dirname, '..', 'dist'))
    const requested = url.pathname === '/' || url.pathname === '/mobile' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '')
    const filePath = normalize(join(distRoot, requested))
    if (!(filePath === distRoot || filePath.startsWith(distRoot + sep)) || !existsSync(filePath)) {
      const fallback = join(distRoot, 'index.html')
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' }); return createReadStream(fallback).pipe(response)
    }
    const mime: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
    response.writeHead(200, { 'content-type': mime[extname(filePath).toLowerCase()] ?? 'application/octet-stream', 'cache-control': requested === 'index.html' ? 'no-cache' : 'public, max-age=86400', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' })
    createReadStream(filePath).pipe(response)
  } catch (error) {
    sendJson(response, 500, { error: error instanceof Error ? error.message : String(error) })
  }
}

async function startLanServer() {
  const configuredPort = Number(process.env.MINIMAX_LAN_PORT)
  const port = Number.isInteger(configuredPort) && configuredPort >= 1024 && configuredPort <= 65535 ? configuredPort : 4178
  lanToken = await loadLanToken()
  return new Promise<void>((resolve) => {
    lanServer = createServer((request, response) => void handleLanRequest(request, response))
    lanServer.once('error', (error) => { lanStatus = { running: false, port, error: error.message }; resolve() })
    lanServer.listen(port, '0.0.0.0', () => {
      const origin = `http://${lanAddress()}:${port}`
      lanStatus = { running: true, port, url: `${origin}/?mobile=1&token=${lanToken}`, desktopUrl: `${origin}/?desktop=1&token=${lanToken}` }
      resolve()
    })
  })
}

function runFfmpeg(executable: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const configured = executable.trim().replace(/^(["'])|(["'])$/g, '') || 'ffmpeg'
    const executableInFolder = join(configured, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
    const resolvedExecutable = existsSync(executableInFolder) ? executableInFolder : configured
    const child = spawn(resolvedExecutable, args, { windowsHide: true })
    let errorText = ''
    child.stderr.on('data', (chunk) => { errorText = `${errorText}${chunk}`.slice(-8000) })
    child.once('error', (error) => reject(new Error(`无法启动 FFmpeg：${error.message}`)))
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error(`FFmpeg 失败（${code}）。${errorText.split('\n').slice(-5).join(' ')}`)))
  })
}

function resolveMediaTool(executable: string, name: 'ffmpeg' | 'ffprobe') {
  const configured = executable.trim().replace(/^("')|("')$/g, '')
  if (configured && extname(configured).toLowerCase() === (process.platform === 'win32' ? '.exe' : '')) {
    const sibling = join(dirname(configured), process.platform === 'win32' ? `${name}.exe` : name)
    if (existsSync(sibling)) return sibling
    return name === 'ffmpeg' ? configured : name
  }
  const candidate = configured ? join(configured, process.platform === 'win32' ? `${name}.exe` : name) : ''
  return candidate && existsSync(candidate) ? candidate : name
}

function runFfprobe(executable: string, args: string[]) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(resolveMediaTool(executable, 'ffprobe'), args, { windowsHide: true })
    let stdout = ''; let stderr = ''
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { stderr = `${stderr}${chunk}`.slice(-8000) })
    child.once('error', (error) => reject(new Error(`无法启动 FFprobe：${error.message}`)))
    child.once('close', (code) => code === 0 ? resolve(stdout) : reject(new Error(`FFprobe 失败（${code}）。${stderr.split('\n').slice(-5).join(' ')}`)))
  })
}

type ClipVideoMetadata = { duration: number; fps: number; frameCount: number; width: number; height: number }

async function probeClipVideoMetadata(input: string, ffmpegPath: string): Promise<ClipVideoMetadata> {
  const raw = await runFfprobe(ffmpegPath, ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=width,height,avg_frame_rate,r_frame_rate,nb_frames,nb_read_frames,duration:format=duration', '-of', 'json', input])
  const payload = JSON.parse(raw) as { streams?: Array<{ width?: number; height?: number; avg_frame_rate?: string; r_frame_rate?: string; nb_frames?: string | number; nb_read_frames?: string | number; duration?: string | number }>; format?: { duration?: string | number } }
  const stream = payload.streams?.[0]
  if (!stream) throw new Error('所选片段中未找到视频流。')
  const parseRate = (value?: string) => { const [numerator, denominator] = String(value ?? '').split('/').map(Number); return denominator > 0 ? numerator / denominator : Number(value) }
  const parsedFps = parseRate(stream.avg_frame_rate) || parseRate(stream.r_frame_rate) || 24
  const fps = Number.isFinite(parsedFps) && parsedFps > 0 ? parsedFps : 24
  const parsedDuration = Number(stream.duration ?? payload.format?.duration ?? 0)
  const duration = Number.isFinite(parsedDuration) && parsedDuration > 0 ? parsedDuration : 0
  const countedFrames = Number(stream.nb_read_frames)
  const declaredFrames = Number(stream.nb_frames)
  const frameCount = Number.isFinite(countedFrames) && countedFrames > 0 ? Math.round(countedFrames) : Number.isFinite(declaredFrames) && declaredFrames > 0 ? Math.round(declaredFrames) : Math.max(1, Math.round(duration * fps))
  return { duration: duration || frameCount / fps, fps, frameCount, width: Number(stream.width) || 0, height: Number(stream.height) || 0 }
}

let observedComfyOutput: { url: string; directory: string; at: number } | null = null

function comfyOutputFromStats(stats: { system?: { argv?: string[] } }) {
  const argv = stats.system?.argv ?? []
  const index = argv.findIndex(value => value === '--output-directory')
  return (index >= 0 ? argv[index + 1] : argv.find(value => value.startsWith('--output-directory='))?.slice('--output-directory='.length))?.trim() || null
}

async function trustedComfyOutputDirectory(settings: AppSettings, requested: string) {
  if (normalize(requested).toLowerCase() === normalize(settings.outputDirectory).toLowerCase()) return true
  const url = cleanUrl(settings.comfyUrl)
  if (observedComfyOutput?.url === url && Date.now() - observedComfyOutput.at < 600_000) {
    return normalize(requested).toLowerCase() === normalize(observedComfyOutput.directory).toLowerCase()
  }
  const stats = await comfyFetch(url, '/system_stats', { signal: AbortSignal.timeout(10_000) }).catch(() => null) as { system?: { argv?: string[] } } | null
  const directory = stats && comfyOutputFromStats(stats)
  if (!directory) return false
  observedComfyOutput = { url, directory, at: Date.now() }
  return normalize(requested).toLowerCase() === normalize(directory).toLowerCase()
}

/**
 * Trusted roots for media deletion, derived in the main process only.
 * The renderer reports what the engine's output directory is for display, but
 * deletion must never trust a renderer-supplied root.
 */
async function trustedMediaOutputRoots(settings: AppSettings): Promise<{ roots: string[]; comfyRootUnavailable: boolean }> {
  const roots: string[] = []
  if (settings.outputDirectory?.trim()) roots.push(normalize(settings.outputDirectory))
  const url = cleanUrl(settings.comfyUrl)
  let directory: string | null = null
  if (observedComfyOutput?.url === url && Date.now() - observedComfyOutput.at < 600_000) {
    directory = observedComfyOutput.directory
  } else {
    const stats = await comfyFetch(url, '/system_stats', { signal: AbortSignal.timeout(10_000) }).catch(() => null) as { system?: { argv?: string[] } } | null
    directory = stats ? comfyOutputFromStats(stats) : null
    if (directory) observedComfyOutput = { url, directory, at: Date.now() }
  }
  if (directory) roots.push(normalize(directory))
  return { roots: [...new Set(roots)], comfyRootUnavailable: !directory }
}

async function comfyUploadLimit(url: string) {
  const features = await comfyFetch(url, '/features', { signal: AbortSignal.timeout(5_000) }).catch(() => null) as { max_upload_size?: unknown } | null
  const advertised = Number(features?.max_upload_size)
  return Number.isFinite(advertised) && advertised > 0 ? advertised : 100 * 1024 * 1024
}

async function fitVideoForComfyUpload(source: string, limit: number, ffmpegPath: string) {
  const budget = Math.floor(limit - Math.min(1024 * 1024, limit * 0.05))
  if ((await stat(source)).size <= budget) return { path: source, temporaryDirectory: null as string | null }
  const metadata = await probeClipVideoMetadata(source, ffmpegPath)
  const bitrate = Math.floor((budget * 8 / metadata.duration * 0.82 - 160_000) / 1000)
  if (bitrate < 250) throw new Error('该视频超出了 ComfyUI 的上传限制。请改用更短的素材，或调大 ComfyUI 的 --max-upload-size 设置。')
  const temporaryDirectory = await mkdtemp(join(tmpdir(), 'davai-comfy-upload-'))
  const output = join(temporaryDirectory, `source-${randomUUID()}-24fps.mp4`)
  try {
    for (const factor of [1, 0.7, 0.5]) {
      const rate = Math.max(250, Math.floor(bitrate * factor))
      await runFfmpeg(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-i', source,
        '-map', '0:v:0', '-map', '0:a:0?', '-vf', 'fps=24,pad=ceil(iw/2)*2:ceil(ih/2)*2',
        '-c:v', 'libx264', '-preset', 'fast', '-b:v', `${rate}k`, '-maxrate', `${rate}k`, '-bufsize', `${rate * 2}k`, '-pix_fmt', 'yuv420p', '-r', '24', '-fps_mode', 'cfr',
        '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-y', output])
      if ((await stat(output)).size <= budget) {
        const prepared = await probeClipVideoMetadata(output, ffmpegPath)
        if (Math.abs(metadata.fps - 24) < 0.01 && prepared.frameCount !== metadata.frameCount) throw new Error(`上传转换把素材从 ${metadata.frameCount} 帧改成了 ${prepared.frameCount} 帧。`)
        if (prepared.width !== Math.ceil(metadata.width / 2) * 2 || prepared.height !== Math.ceil(metadata.height / 2) * 2) throw new Error('上传转换改变了视频分辨率。')
        return { path: output, temporaryDirectory }
      }
    }
    throw new Error('FFmpeg 无法把该视频压缩到 ComfyUI 的上传限制以内。请改用更短的素材，或调大 --max-upload-size。')
  } catch (error) {
    await unlink(output).catch(() => undefined)
    await rmdir(temporaryDirectory).catch(() => undefined)
    throw error
  }
}

async function uploadFileToComfy(url: string, source: string, subfolder: string, limit: number) {
  const name = basename(source).replace(/["\r\n\\]/g, '_')
  const safeSubfolder = subfolder.replace(/[\r\n]/g, '')
  const boundary = `davai-${randomUUID()}`
  const prefix = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="${name}"\r\nContent-Type: application/octet-stream\r\n\r\n`)
  const suffix = Buffer.from(`\r\n--${boundary}\r\nContent-Disposition: form-data; name="type"\r\n\r\ninput\r\n--${boundary}\r\nContent-Disposition: form-data; name="subfolder"\r\n\r\n${safeSubfolder}\r\n--${boundary}\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n--${boundary}--\r\n`)
  const length = (await stat(source)).size + prefix.length + suffix.length
  if (length > limit) throw new Error('该文件超出 ComfyUI 的上传限制。请改用更小的素材，或调大 ComfyUI 的 --max-upload-size 设置。')
  const body = Readable.from((async function* () {
    yield prefix
    for await (const chunk of createReadStream(source)) yield chunk
    yield suffix
  })())
  return comfyFetch(url, '/upload/image', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}`, 'Content-Length': String(length) },
    body: Readable.toWeb(body) as unknown as BodyInit,
    duplex: 'half',
    signal: AbortSignal.timeout(300_000),
  } as RequestInit & { duplex: 'half' })
}

function clipMasterSlug(value: string) {
  const stem = basename(value).replace(/\.[^.]+$/, '')
  return (stem || 'clip').replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'clip'
}

async function nextClipMasterPath(folder: string, stem: string, extension: string, alwaysVersion = false) {
  let version = 1
  const candidate = (value: number) => join(folder, `${stem}${alwaysVersion || value > 1 ? `_v${String(value).padStart(3, '0')}` : ''}.${extension}`)
  while (existsSync(candidate(version))) version += 1
  return candidate(version)
}

function runTool(executable: string, args: string[], label: string) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(executable, args, { windowsHide: true })
    let errorText = ''
    child.stderr.on('data', (chunk) => { errorText = `${errorText}${chunk}`.slice(-8000) })
    child.once('error', (error) => reject(new Error(`无法启动 ${label}：${error.message}`)))
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error(`${label}失败（${code}）。${errorText.split('\n').slice(-5).join(' ')}`)))
  })
}

const RIFE_RELEASE_URL = 'https://github.com/nihui/rife-ncnn-vulkan/releases/download/20221029/rife-ncnn-vulkan-20221029-windows.zip'
function rifeDirectory() { return join(app.getPath('userData'), 'tools', 'rife-ncnn-vulkan') }
async function findRifeExecutable(root = rifeDirectory()): Promise<string | null> {
  try {
    const entries = await readdir(root, { withFileTypes: true })
    for (const entry of entries) {
      const candidate = join(root, entry.name)
      if (entry.isFile() && entry.name.toLowerCase() === 'rife-ncnn-vulkan.exe') return candidate
      if (entry.isDirectory()) { const nested = await findRifeExecutable(candidate); if (nested) return nested }
    }
  } catch { /* Not installed yet. */ }
  return null
}

async function resolveUploadSource(source: string) {
  if (!source.startsWith('minimax-media:')) {
    if (!existsSync(source) || !selectedMediaExtensions.has(extname(source).toLowerCase())) throw new Error('所选媒体文件不可用。')
    return source
  }
  const parsed = new URL(source)
  if (parsed.hostname === 'local' || parsed.hostname === 'selected') {
    const path = parsed.searchParams.get('path') ?? ''
    if (!existsSync(path) || !selectedMediaExtensions.has(extname(path).toLowerCase())) throw new Error('所选媒体文件不可用。')
    return path
  }
  if (parsed.hostname === 'comfy') {
    const upstream = parsed.searchParams.get('url')
    if (!upstream) throw new Error('缺少 ComfyUI 视频地址。')
    const configured = new URL(cleanUrl((await loadSettings()).comfyUrl))
    const target = new URL(upstream)
    if (target.origin !== configured.origin || target.pathname !== '/view') throw new Error('该视频不在所配置的 ComfyUI 服务器上。')
    const response = await fetch(target, { headers: engineAuthHeaders((await loadSettings()).comfyUrl), signal: AbortSignal.timeout(90_000) }).catch((error: unknown) => {
      if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) throw new Error('ComfyUI 未在 90 秒内返回源视频。请检查其连接后重试。')
      throw error
    })
    if (!response.ok) throw new Error(`无法获取 ComfyUI 视频（${response.status}）。`)
    if (!response.body) throw new Error('ComfyUI 返回了空的视频响应。')
    const extension = extname(target.searchParams.get('filename') ?? '').toLowerCase()
    if (!selectedMediaExtensions.has(extension)) throw new Error('不支持该 ComfyUI 媒体类型。')
    const temporary = join(app.getPath('temp'), `minimax-upload-${randomUUID()}${extension}`)
    try { await pipeline(Readable.fromWeb(response.body as unknown as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(temporary)) }
    catch (error) { await unlink(temporary).catch(() => undefined); throw error }
    return temporary
  }
  throw new Error('不支持的媒体来源。')
}

async function resolveVideoSource(source: string) {
  const resolved = await resolveUploadSource(source)
  if (!mediaExtensions.has(extname(resolved).toLowerCase())) throw new Error('所选视频文件不可用。')
  return resolved
}

let movieEditorWindow: BrowserWindow | null = null
let studioWindow: BrowserWindow | null = null

/** Full-screen themed windows (studio + movie editor). Popout chrome is decided
 *  at creation time and never re-themed at runtime (the monitor stays dark, D7). */
const themedWindows = new Set<BrowserWindow>()

/** Windows that show media only. They are color-judging surfaces (D7): their
 *  native chrome stays dark in every theme. */
function applyShellToWindow(window: BrowserWindow, shell: NativeShell) {
  if (window.isDestroyed()) return
  try { window.setBackgroundColor(shell.backgroundColor) } catch { /* pre-usage windows may reject late color changes */ }
  if (process.platform === 'win32') {
    try { window.setTitleBarOverlay(shell.titleBarOverlay) } catch { /* overlay needs hidden title bar support */ }
  }
}

async function themeWindowShell(window: BrowserWindow) {
  const settings = await loadSettings()
  const shell = shellFor(settings.theme)
  applyShellToWindow(window, shell)
  themedWindows.add(window)
  window.once('closed', () => themedWindows.delete(window))
  nativeTheme.themeSource = settings.theme === 'light' ? 'light' : 'dark'
}

async function createMovieEditorWindow() {
  if (movieEditorWindow && !movieEditorWindow.isDestroyed()) { movieEditorWindow.focus(); return }
  const settings = await loadSettings()
  const shell = shellFor(settings.theme)
  const window = new BrowserWindow({
    width: 1480, height: 940, minWidth: 980, minHeight: 680,
    backgroundColor: shell.backgroundColor, title: 'DavAi 影片剪辑',
    autoHideMenuBar: true,
    webPreferences: { preload: join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  })
  movieEditorWindow = window
  window.setMenuBarVisibility(false)
  void themeWindowShell(window).catch(() => undefined)
  window.webContents.setZoomFactor(settings.uiScale / 100)
  window.on('closed', () => { if (movieEditorWindow === window) movieEditorWindow = null })
  const devUrl = process.env.VITE_DEV_SERVER_URL
  if (devUrl) void window.loadURL(`${devUrl}${devUrl.includes('?') ? '&' : '?'}movieEditor=1`)
  else void window.loadFile(join(__dirname, '..', 'dist', 'index.html'), { query: { movieEditor: '1' } })
}

async function createWindow() {
  const settings = await loadSettings()
  const shell = shellFor(settings.theme)
  const window = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 860,
    minHeight: 620,
    backgroundColor: shell.backgroundColor,
    titleBarStyle: 'hidden',
    // Linux 的 WCO 只画底色不画按钮（无 glyph、点击无响应），预留条反而盖住右上角；
    // Linux 由渲染进程画 caption 按钮（window:get-controls 的 domControls）。
    // macOS 交通灯在左上，overlay 同样没有意义——只有 Windows 保留原生 WCO。
    ...(process.platform === 'win32' ? { titleBarOverlay: { ...shell.titleBarOverlay } } : {}),
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  studioWindow = window
  window.on('closed', () => { if (studioWindow === window) studioWindow = null })
  // 最大化/还原后推送状态，渲染进程据此切换「最大化/还原」图标。
  const pushControlsState = () => {
    if (!window.isDestroyed()) window.webContents.send('window:controls-state', { maximized: window.isMaximized() })
  }
  window.on('maximize', pushControlsState)
  window.on('unmaximize', pushControlsState)
  window.setMenuBarVisibility(false)
  void themeWindowShell(window).catch(() => undefined)
  window.webContents.setZoomFactor(settings.uiScale / 100)
  window.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (url !== 'about:blank') return { action: 'deny' }
    const isPreviewMonitor = frameName === 'davai-video-studio-preview' || frameName === 'davai-continuation'
    const popoutShell = shellFor(cachedShellTheme)
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        // The monitor is intentionally a wide, independently movable surface.
        // Other popouts (for example, the copilot) retain their compact layout.
        width: isPreviewMonitor ? 1080 : 560,
        height: isPreviewMonitor ? 720 : 780,
        minWidth: isPreviewMonitor ? 560 : 420,
        minHeight: isPreviewMonitor ? 420 : 560,
        resizable: true,
        movable: true,
        // The chrome matches the theme from the first frame — media windows
        // included (no dark-studio carve-out).
        backgroundColor: popoutShell.backgroundColor,
        titleBarStyle: 'hidden',
        titleBarOverlay: { ...popoutShell.titleBarOverlay },
        webPreferences: {
          preload: join(__dirname, 'preload.js'),
          contextIsolation: true,
          nodeIntegration: false,
        },
      },
    }
  })
  window.webContents.on('did-create-window', (child) => {
    child.setMenuBarVisibility(false)
    // Popout chrome follows the theme at creation — media windows included.
    void loadSettings().then((settings) => applyShellToWindow(child, shellFor(settings.theme))).catch(() => undefined)
  })
  const devUrl = process.env.VITE_DEV_SERVER_URL
  if (devUrl) void window.loadURL(devUrl)
  else void window.loadFile(join(__dirname, '..', 'dist', 'index.html'))
}

// The repair must run before Chromium initializes its LevelDB session. A failed
// swap leaves the pending marker and the original storage in place.
const repairRequestedAtLaunch = existsSync(pendingBrowserStorageMigrationPath())
// The pre-rename Oyama profile wins over the older MiniMax sources: its Local
// Storage is the newest copy of the same app's workspace state.
const legacyProfileAtLaunch = rebrandUserDataPaths().find((path) => existsSync(path)) ?? legacyUserDataPaths().find((path) => existsSync(path))
const initialLegacyImport = !existsSync(legacyMigrationMarkerPath()) && !existsSync(rebrandMigrationMarkerPath()) && !existsSync(settingsPath())
let browserStorageRestoredAtLaunch = false
let browserStorageBackupPathAtLaunch: string | undefined
let browserStorageRestoreError: string | undefined
if (!existsSync(factoryResetMarkerPath()) && legacyProfileAtLaunch && (repairRequestedAtLaunch || initialLegacyImport)) {
  try {
    const restored = restoreLegacyLocalStorage(legacyProfileAtLaunch, app.getPath('userData'))
    browserStorageRestoredAtLaunch = true
    browserStorageBackupPathAtLaunch = restored.backupPath
  } catch (error) {
    browserStorageRestoreError = error instanceof Error ? error.message : String(error)
  }
}

app.whenReady().then(async () => {
  if (existsSync(factoryResetMarkerPath())) {
    await session.defaultSession.clearStorageData()
    await saveSettings(defaultSettings())
    await saveLanToken(randomUUID().replace(/-/g, ''))
    await writeAtomicFile(legacyMigrationMarkerPath(), JSON.stringify({ factoryReset: true, browserStorageMigrated: true }))
    await writeAtomicFile(rebrandMigrationMarkerPath(), JSON.stringify({ factoryReset: true, browserStorageMigrated: true }))
    if (existsSync(pendingBrowserStorageMigrationPath())) await unlink(pendingBrowserStorageMigrationPath())
    await unlink(factoryResetMarkerPath())
  }
  const repairBrowserStorage = existsSync(pendingBrowserStorageMigrationPath())
  try {
    if (browserStorageRestoreError) throw new Error(browserStorageRestoreError)
    await migrateLegacyUserData({ force: repairBrowserStorage, browserStorageRestored: browserStorageRestoredAtLaunch, browserStorageBackupPath: browserStorageBackupPathAtLaunch })
    if (repairBrowserStorage) await unlink(pendingBrowserStorageMigrationPath())
  } catch (error) {
    // A locked profile must never turn a recoverable import into a startup crash.
    const message = error instanceof Error ? error.message : String(error)
    await writeAtomicFile(pendingBrowserStorageMigrationPath(), `${JSON.stringify({ requestedAt: new Date().toISOString(), error: message })}\n`).catch(() => undefined)
  }
  await startLanServer()
  protocol.handle('minimax-media', async (request) => {
    const requestUrl = new URL(request.url)
    if (requestUrl.hostname === 'comfy') {
      const target = requestUrl.searchParams.get('url')
      if (!target) return new Response('Missing ComfyUI media URL', { status: 400 })
      const settings = await loadSettings()
      const configuredUrl = new URL(cleanUrl(settings.comfyUrl))
      const targetUrl = new URL(target)
      if (targetUrl.origin !== configuredUrl.origin || targetUrl.pathname !== '/view') {
        return new Response('Media URL is outside the configured ComfyUI server', { status: 403 })
      }
      const outputFile = {
        filename: targetUrl.searchParams.get('filename'),
        subfolder: targetUrl.searchParams.get('subfolder') ?? '',
        type: targetUrl.searchParams.get('type') ?? 'output',
      }
      const local = resolveComfyOutput(settings.outputDirectory, outputFile)
        ?? (observedComfyOutput?.url === cleanUrl(settings.comfyUrl) ? resolveComfyOutput(observedComfyOutput.directory, outputFile) : null)
      if (local && selectedMediaExtensions.has(extname(local).toLowerCase())) return localMediaResponse(local, request)
      let upstream: Response
      try { upstream = await net.fetch(targetUrl.toString(), { headers: { ...request.headers, ...engineAuthHeaders(settings.comfyUrl) } }) }
      catch { return new Response('ComfyUI is unavailable and this media is not in the configured output folder.', { status: 503 }) }
      const headers = new Headers(upstream.headers)
      headers.delete('content-security-policy')
      headers.delete('content-disposition')
      headers.set('access-control-allow-origin', '*')
      return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers })
    }

    const requestedPath = requestUrl.searchParams.get('path')
    if (!requestedPath) return new Response('Missing media path', { status: 400 })
    if (requestUrl.hostname === 'thumbnail') {
      const root = resolve(app.getPath('userData'), 'video-thumbnails')
      const candidate = resolve(requestedPath)
      if (!isPathInsideRoot(root, candidate, process.platform) || extname(candidate).toLowerCase() !== '.jpg' || !existsSync(candidate)) return new Response('Thumbnail is unavailable', { status: 404 })
      return localMediaResponse(candidate, request)
    }
    if (requestUrl.hostname === 'selected') {
      if (!existsSync(requestedPath) || !selectedMediaExtensions.has(extname(requestedPath).toLowerCase())) return new Response('Selected media is unavailable', { status: 404 })
      return localMediaResponse(requestedPath, request)
    }
    const configuredOutput = (await loadSettings()).outputDirectory?.trim()
    if (!configuredOutput || !isAbsolutePath(requestedPath, process.platform)) return new Response('Media is outside the configured output directory', { status: 403 })
    const configured = resolve(configuredOutput)
    const candidate = resolve(requestedPath)
    if (!isPathInsideRoot(configured, candidate, process.platform) || !existsSync(candidate)) return new Response('Media is outside the configured output directory', { status: 403 })
    return localMediaResponse(candidate, request)
  })
  ipcMain.handle('settings:get', () => loadSettings())
  ipcMain.handle('migration:legacy-status', () => legacyMigrationStatus())
  ipcMain.handle('migration:run', async (_event, replaceBrowserStorage = false) => {
    if (replaceBrowserStorage === true) {
      await writeAtomicFile(pendingBrowserStorageMigrationPath(), `${JSON.stringify({ requestedAt: new Date().toISOString() })}\n`)
      app.relaunch()
      // Quit gracefully so Chromium releases the destination LevelDB lock.
      app.quit()
      return { available: true, migrated: false, needsBrowserStorageRepair: false }
    }
    await migrateLegacyUserData({ force: true })
    return legacyMigrationStatus()
  })
  ipcMain.handle('system:gpu-telemetry', () => readGpuTelemetry())
  ipcMain.handle('render-benchmarks:get', () => loadRenderBenchmarks())
  ipcMain.handle('render-benchmarks:save', (_event, benchmarks: unknown) => saveRenderBenchmarks(benchmarks))
  ipcMain.handle('window:set-always-on-top', (event, enabled: boolean) => {
    const target = BrowserWindow.fromWebContents(event.sender)
    if (!target) return false
    target.setAlwaysOnTop(Boolean(enabled), 'floating')
    return target.isAlwaysOnTop()
  })
  // 窗口按钮的平台归属：Linux 主窗口没有原生 caption 按钮，渲染进程画的
  // 最小化/最大化/关闭经这几条通道落到真实窗口；Windows 走原生 WCO（右上要
  // 预留）；macOS 交通灯在左上。浏览器（LAN desktop / dev:web）没有 caption
  // 概念——渲染进程据 reserved 收掉预留槽，不画假按钮。
  ipcMain.handle('window:get-controls', (event) => {
    const target = BrowserWindow.fromWebContents(event.sender)
    return {
      // Linux 由 DOM 画 caption 按钮；Windows 用原生 WCO（右上预留）；其余无 caption。
      domControls: process.platform === 'linux',
      reserved: process.platform === 'win32',
      maximized: Boolean(target && !target.isDestroyed() && target.isMaximized()),
    }
  })
  ipcMain.handle('window:minimize', (event) => {
    const target = BrowserWindow.fromWebContents(event.sender)
    if (!target || target.isDestroyed()) return false
    target.minimize()
    return true
  })
  ipcMain.handle('window:toggle-maximize', (event) => {
    const target = BrowserWindow.fromWebContents(event.sender)
    if (!target || target.isDestroyed()) return null
    if (target.isMaximized()) target.unmaximize()
    else target.maximize()
    return target.isMaximized()
  })
  ipcMain.handle('window:close', (event) => {
    const target = BrowserWindow.fromWebContents(event.sender)
    if (!target || target.isDestroyed()) return false
    target.close()
    return true
  })
  ipcMain.handle('window:open-studio', () => { if (!studioWindow || studioWindow.isDestroyed()) { void createWindow(); return } if (studioWindow.isMinimized()) studioWindow.restore(); studioWindow.show(); studioWindow.focus() })
  ipcMain.handle('window:open-movie-editor', () => { void createMovieEditorWindow() })
  ipcMain.handle('video:continuation-source', async (_event, sources: string[], throughTime: number | null, outputDirectory: string, ffmpegPath: string) => {
    if (!Array.isArray(sources) || !sources.length || sources.length > 8) throw new Error('请选择有效的续接来源。')
    if (throughTime !== null && (!Number.isFinite(throughTime) || throughTime < 0)) throw new Error('请选择有效的来源帧。')
    let input = ''
    let temporaryInput = false
    let lastError: unknown
    for (const source of sources) {
      try {
        input = await resolveVideoSource(source)
        temporaryInput = source.startsWith('minimax-media:') && new URL(source).hostname === 'comfy'
        break
      } catch (error) { lastError = error }
    }
    if (!input) throw lastError ?? new Error('源视频不可用。')
    try {
    const metadata = await probeClipVideoMetadata(input, ffmpegPath)
    if (throughTime !== null && throughTime >= metadata.duration) throw new Error('所选帧超出了该素材的范围。请选择视频内的帧。')
    // LoadVideo preserves native cadence, while the H3 merger uses 24 fps.
    // Normalize before loading so a 30/60 fps source cannot play in slow motion.
    const frames = throughTime === null ? Math.max(1, Math.round(metadata.duration * 24)) : Math.floor(throughTime * 24) + 1
    const folder = join(outputDirectory, 'continuations', '_sources')
    await mkdir(folder, { recursive: true })
    const output = join(folder, `source-${randomUUID()}.mp4`)
    const audioStreams = JSON.parse(await runFfprobe(ffmpegPath, ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=index', '-of', 'json', input])) as { streams?: unknown[] }
    const hasAudio = Boolean(audioStreams.streams?.length)
    await runFfmpeg(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-i', input,
      ...(!hasAudio ? ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo'] : []),
      '-map', '0:v:0', '-map', hasAudio ? '0:a:0' : '1:a:0', '-vf', `fps=24,trim=end_frame=${frames},setpts=PTS-STARTPTS,pad=ceil(iw/2)*2:ceil(ih/2)*2`,
      '-af', `apad,atrim=duration=${frames / 24},asetpts=PTS-STARTPTS`,
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', '24', '-fps_mode', 'cfr',
      '-c:a', 'aac', '-movflags', '+faststart', '-n', output]).catch(async error => {
        await unlink(output).catch(() => undefined)
        throw error
      })
    return output
    } finally {
      if (temporaryInput) await unlink(input).catch(() => undefined)
    }
  })
  ipcMain.handle('window:open-dev-tools', (event) => {
    const target = BrowserWindow.fromWebContents(event.sender)
    if (!target || target.isDestroyed()) throw new Error('当前窗口不可用。请重新打开工作室后重试。')
    target.webContents.openDevTools({ mode: 'detach', activate: true })
  })
  ipcMain.handle('video:export', async (event, source: string, suggestedName: string) => {
    const input = await resolveVideoSource(source)
    const extension = extname(input).slice(1)
    const owner = BrowserWindow.fromWebContents(event.sender)
    const options = { title: '导出视频', defaultPath: `${basename(suggestedName).replace(/\.[^.]+$/, '').replace(/[<>:"/\\|?*]/g, '-')}.${extension}`, filters: [{ name: '视频', extensions: [extension] }] }
    const result = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return null
    if (resolve(input) === resolve(result.filePath)) throw new Error('请选择其他保存位置，以保留源视频。')
    // An export must never replace a source or an earlier saved version.
    await copyFile(input, result.filePath, constants.COPYFILE_EXCL).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'EEXIST') throw new Error('该文件已存在。请为本次导出选择新的文件名。')
      throw error
    })
    return result.filePath
  })
  ipcMain.handle('lan:status', () => lanStatus)
  ipcMain.handle('lan:sync-characters', (_event, characters: unknown[]) => { mobileCharacterLibrary = Array.isArray(characters) ? characters : []; return { synced: mobileCharacterLibrary.length } })
  ipcMain.handle('lan:rotate-token', async () => {
    lanToken = randomUUID().replace(/-/g, '')
    await saveLanToken(lanToken)
    if (lanStatus.running) {
      const origin = `http://${lanAddress()}:${lanStatus.port ?? 4178}`
      lanStatus = { ...lanStatus, url: `${origin}/?mobile=1&token=${lanToken}`, desktopUrl: `${origin}/?desktop=1&token=${lanToken}` }
    }
    return lanStatus
  })
  ipcMain.handle('settings:save', (_event, settings: AppSettings) => saveSettings(settings))
  ipcMain.handle('settings:factory-reset', (_event, confirmation: unknown) => factoryResetSettings(confirmation))
  ipcMain.handle('workflow:export-json', async (_event, suggestedName: string, workflow: unknown) => {
    const safeName = basename(String(suggestedName || 'minimax-workflow.json')).replace(/[^a-z0-9._ -]/gi, '_')
    const result = await dialog.showSaveDialog({
      title: '导出 ComfyUI API 工作流',
      defaultPath: join(app.getPath('documents'), safeName.toLowerCase().endsWith('.json') ? safeName : `${safeName}.json`),
      filters: [{ name: 'ComfyUI 工作流 JSON', extensions: ['json'] }],
    })
    if (result.canceled || !result.filePath) return null
    const filePath = result.filePath.toLowerCase().endsWith('.json') ? result.filePath : `${result.filePath}.json`
    await writeAtomicFile(filePath, `${JSON.stringify(workflow, null, 2)}\n`)
    return filePath
  })
  ipcMain.handle('window:set-ui-scale', (event, scale: number) => {
    const target = BrowserWindow.fromWebContents(event.sender)
    const value = Math.max(0.75, Math.min(1.5, Number(scale) || 1))
    target?.webContents.setZoomFactor(value)
    return Math.round(value * 100)
  })
  ipcMain.handle('theme:set-native-shell', (_event, theme: string) => {
    const shell = shellFor(theme)
    // Keep the creation-time shell in step with the live theme.
    cachedShellTheme = theme === 'blue' || theme === 'comfy' || theme === 'light' ? theme : 'green'
    nativeTheme.themeSource = theme === 'light' ? 'light' : 'dark'
    for (const window of themedWindows) applyShellToWindow(window, shell)
    return true
  })
  ipcMain.handle('dialog:directory', async (_event, initialPath?: string) => {
    const result = await dialog.showOpenDialog({
      defaultPath: initialPath && existsSync(initialPath) ? initialPath : undefined,
      properties: ['openDirectory', 'createDirectory'],
    })
    return result.canceled ? null : result.filePaths[0]
  })
  ipcMain.handle('dialog:media', async (_event, type: 'image' | 'video' | 'audio') => {
    const filters = {
      image: { name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp'] },
      video: { name: '视频', extensions: ['mp4', 'mov', 'mkv', 'webm'] },
      audio: { name: '音频', extensions: ['wav', 'mp3', 'flac', 'm4a', 'ogg'] },
    }
    const result = await dialog.showOpenDialog({ properties: ['openFile'], filters: [filters[type]] })
    return result.canceled ? null : { path: result.filePaths[0], name: basename(result.filePaths[0]) }
  })
  ipcMain.handle('dialog:videos', async () => {
    const result = await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'], filters: [{ name: '视频', extensions: ['mp4', 'mov', 'mkv', 'webm'] }] })
    if (result.canceled) return []
    return result.filePaths.map((path) => ({ path, name: basename(path) }))
  })
  ipcMain.handle('models:scan', async (_event, settings: AppSettings) => collectModelInventory(settings))
  ipcMain.handle('comfy:status', async (_event, url: string) => {
    const started = Date.now()
    try {
      const stats = await comfyFetch(url, '/system_stats', { signal: AbortSignal.timeout(15_000) }) as { system?: { argv?: string[] } }
      const detectedOutputDirectory = comfyOutputFromStats(stats)
      const settings = await loadSettings()
      if (cleanUrl(url) === cleanUrl(settings.comfyUrl)) observedComfyOutput = detectedOutputDirectory ? { url: cleanUrl(url), directory: detectedOutputDirectory, at: Date.now() } : null
      return { connected: true, latencyMs: Date.now() - started, stats, detectedOutputDirectory }
    } catch (error) {
      return { connected: false, latencyMs: Date.now() - started, error: error instanceof Error ? error.message : String(error) }
    }
  })
  ipcMain.handle('comfy:submit', async (_event, url: string, prompt: unknown, clientId?: string) => {
    try {
      const result = await comfyFetch(url, '/prompt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, client_id: clientId ?? randomUUID() }),
      signal: AbortSignal.timeout(60_000),
      }) as { prompt_id?: unknown; node_errors?: unknown }
      if (typeof result.prompt_id !== 'string' || !result.prompt_id) throw new Error('ComfyUI 已接受请求，但未返回提示词 ID。重试前请先检查其队列，以免重复渲染。')
      return result
    } catch (error) {
      if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) throw new Error('ComfyUI 未在一分钟内响应工作流提交。重试前请先检查其队列，以免重复渲染。')
      throw error
    }
  })
  ipcMain.handle('comfy:queue', (_event, url: string) => comfyFetch(url, '/queue', { signal: AbortSignal.timeout(10_000) }))
  ipcMain.handle('comfy:info', (_event, url: string) => comfyFetch(url, '/object_info', { signal: AbortSignal.timeout(30_000) }))
  ipcMain.handle('comfy:upload-data', async (_event, url: string, data: string) => {
    if (!data.startsWith('data:image/png;base64,') || data.length > 64_000_000) throw new Error('无效的预处理图片。')
    const form = new FormData()
    form.append('image', new Blob([Buffer.from(data.split(',')[1], 'base64')], { type: 'image/png' }), `frame-${randomUUID()}.png`)
    form.append('type', 'input')
    form.append('subfolder', 'minimax-desktop')
    return comfyFetch(url, '/upload/image', { method: 'POST', body: form })
  })
  ipcMain.handle('comfy:output-image', async (_event, url: string, file: { filename: string; subfolder?: string; type?: string }) => {
    const query = new URLSearchParams({ filename: file.filename, subfolder: file.subfolder ?? '', type: file.type ?? 'output' })
    const response = await fetch(`${cleanUrl(url)}/view?${query}`, { headers: engineAuthHeaders(url) })
    if (!response.ok) throw new Error(`图片下载失败（${response.status}）。`)
    const mime = response.headers.get('content-type')?.split(';')[0] ?? ''
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) throw new Error('ComfyUI 未返回受支持的图片。')
    return `data:${mime};base64,${Buffer.from(await response.arrayBuffer()).toString('base64')}`
  })
  ipcMain.handle('comfy:save-output-image', async (_event, url: string, file: { filename: string; subfolder?: string; type?: string }, requestedOutput: string, purpose: 'character' | 'photo-edit' | 'image-creation' = 'character') => {
    const settings = await loadSettings()
    const outputDirectory = normalize(requestedOutput)
    if (outputDirectory.toLowerCase() !== normalize(settings.outputDirectory).toLowerCase()) throw new Error('图片必须保存在配置的输出文件夹内。')
    const folders = { character: 'MiniMax Character References', 'photo-edit': 'FireRed Photo Edits', 'image-creation': 'Created Images' }
    if (!Object.hasOwn(folders, purpose)) throw new Error('未知的图片输出用途。')
    const local = resolveComfyOutput(outputDirectory, file)
    const localExtension = local ? extname(local).toLowerCase() : ''
    let imageBytes: Buffer | null = null
    let extension = ''
    if (local && ['.png', '.jpg', '.jpeg', '.webp'].includes(localExtension)) {
      imageBytes = await readFile(local)
      extension = localExtension
    } else {
      const query = new URLSearchParams({ filename: basename(file.filename), subfolder: file.subfolder ?? '', type: file.type ?? 'output' })
      const response = await fetch(`${cleanUrl(url)}/view?${query}`, { headers: engineAuthHeaders(url) })
      if (!response.ok) throw new Error(`图片下载失败（${response.status}）。`)
      const mime = response.headers.get('content-type')?.split(';')[0] ?? ''
      extension = mime === 'image/jpeg' ? '.jpg' : mime === 'image/webp' ? '.webp' : mime === 'image/png' ? '.png' : ''
      if (!extension) throw new Error('ComfyUI 未返回受支持的图片。')
      imageBytes = Buffer.from(await response.arrayBuffer())
    }
    const directory = join(outputDirectory, folders[purpose])
    await mkdir(directory, { recursive: true })
    const prefix = purpose === 'character' ? 'character' : purpose === 'photo-edit' ? 'photo-edit' : 'created-image'
    const target = join(directory, `${prefix}-${Date.now()}-${randomUUID().slice(0, 8)}${extension}`)
    await writeFile(target, imageBytes)
    return { path: target, name: basename(target) }
  })
  ipcMain.handle('comfy:save-still-image', async (_event, url: string, file: { filename: string; subfolder?: string; type?: string }, requestedOutput: string) => {
    const settings = await loadSettings()
    const outputDirectory = normalize(requestedOutput)
    if (outputDirectory.toLowerCase() !== normalize(settings.outputDirectory).toLowerCase()) throw new Error('参考静帧必须保存在配置的输出文件夹内。')
    const query = new URLSearchParams({ filename: basename(file.filename), subfolder: file.subfolder ?? '', type: file.type ?? 'output' })
    const response = await fetch(`${cleanUrl(url)}/view?${query}`, { headers: engineAuthHeaders(url) })
    if (!response.ok) throw new Error(`参考静帧下载失败（${response.status}）。`)
    const mime = response.headers.get('content-type')?.split(';')[0] ?? ''
    const extension = mime === 'image/jpeg' ? '.jpg' : mime === 'image/webp' ? '.webp' : mime === 'image/png' ? '.png' : ''
    if (!extension) throw new Error('ComfyUI 未返回受支持的参考静帧。')
    const directory = join(outputDirectory, 'MiniMax Reference Stills')
    await mkdir(directory, { recursive: true })
    const target = join(directory, `ref2va-still-${Date.now()}-${randomUUID().slice(0, 8)}${extension}`)
    await writeFile(target, Buffer.from(await response.arrayBuffer()))
    return { path: target, name: basename(target) }
  })
  ipcMain.handle('comfy:history', (_event, url: string, promptId: string) => comfyFetch(url, `/history/${encodeURIComponent(promptId)}`, { signal: AbortSignal.timeout(10_000) }))
  ipcMain.handle('comfy:cancel', async (_event, url: string, promptId: string) => {
    if (typeof promptId !== 'string') throw new Error('取消生成需要 ComfyUI 提示词 ID。')
    return cancelComfyPrompt(promptId, (path, init) => fetch(`${cleanUrl(url)}${path}`, { ...init, headers: { ...engineAuthHeaders(url), ...init?.headers }, signal: AbortSignal.timeout(10_000) }))
  })
  ipcMain.handle('outputs:latest', async (_event, outputDirectory: string, since: number, kind: 'video' | 'audio' = 'video') => {
    const path = await findLatestMedia(outputDirectory, since, kind)
    return path ? `minimax-media://local?path=${encodeURIComponent(path)}` : null
  })
  // The mmh3 engine is a second renderer that speaks HTTP instead of ComfyUI's
  // graph API. It lives behind the same bridge as everything else: the
  // renderer never opens a socket of its own.
  ipcMain.handle('mmh3:status', async (_event, baseUrl: string) => mmh3Status(baseUrl))
  ipcMain.handle('mmh3:submit', async (_event, baseUrl: string, fields: Record<string, string | number>, files: Mmh3FileField[] = [], repeats: Mmh3RepeatField[] = []) => mmh3Submit(baseUrl, mmh3Fields(fields), files, repeats))
  ipcMain.handle('mmh3:submit-image', async (_event, baseUrl: string, fields: Record<string, string | number>, files: Mmh3FileField[] = []) => mmh3SubmitImage(baseUrl, mmh3Fields(fields), files))
  ipcMain.handle('mmh3:job', async (_event, baseUrl: string, id: string) => mmh3Job(baseUrl, id))
  ipcMain.handle('mmh3:list', async (_event, baseUrl: string) => mmh3List(baseUrl))
  ipcMain.handle('mmh3:delete', async (_event, baseUrl: string, id: string) => mmh3Delete(baseUrl, id))
  ipcMain.handle('mmh3:download', async (_event, baseUrl: string, id: string, kind: 'video' | 'image', outputDirectory: string, fileName: string) => mmh3Download(baseUrl, id, kind, outputDirectory, fileName))
  ipcMain.handle('mmh3:release-comfy', async (_event, comfyUrl: string) => releaseComfyMemory(comfyUrl))
  ipcMain.handle('mmh3:interrupt', async (_event, baseUrl: string, id: string) => mmh3Interrupt(baseUrl, id))
  ipcMain.handle('mmh3:recipes', async (_event, baseUrl: string) => mmh3Recipes(baseUrl))
  ipcMain.handle('mmh3:models', async (_event, baseUrl: string) => mmh3Models(baseUrl))
  ipcMain.handle('outputs:resolve', async (_event, outputDirectory: string, file: { filename?: unknown; subfolder?: unknown; type?: unknown }) => {
    const settings = await loadSettings()
    if (!await trustedComfyOutputDirectory(settings, outputDirectory)) return null
    // DesktopApi.resolveOutput promises a filesystem path. Callers persist this
    // value for frame extraction and create a media URL separately. Returning a
    // minimax-media URL here caused that URL to be treated as a path and made
    // continuation fail after otherwise successful renders.
    return resolveComfyOutput(outputDirectory, file)
  })
  ipcMain.handle('comfy:upload', async (_event, url: string, filePath: string, subfolder = 'minimax-desktop') => {
    // Completed jobs may persist a minimax-media URL instead of a filesystem
    // path. Resolve it through the same guarded media loader used by frame
    // extraction so continuation can reuse a video that already previews.
    const source = await resolveUploadSource(filePath)
    const temporarySource = filePath.startsWith('minimax-media:') && new URL(filePath).hostname === 'comfy'
    let converted: { path: string; temporaryDirectory: string | null } | null = null
    try {
      const limit = await comfyUploadLimit(url)
      const fileSize = (await stat(source)).size
      if (mediaExtensions.has(extname(source).toLowerCase()) && fileSize > limit - Math.min(1024 * 1024, limit * 0.05)) {
        converted = await fitVideoForComfyUpload(source, limit, (await loadSettings()).ffmpegPath)
      }
      try { return await uploadFileToComfy(url, converted?.path ?? source, subfolder, limit) }
      catch (error) {
        if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) throw new Error(`ComfyUI 未能在五分钟内完成 ${basename(source)} 的上传。请确认 ComfyUI 响应正常后重试。`)
        if (error instanceof Error && /Maximum request body size|ComfyUI returned 413|ComfyUI 返回了 413|Upload exceeds server limit/i.test(error.message)) throw new Error('ComfyUI 因超出大小限制拒绝了本次上传。请改用更短的素材，或调大 ComfyUI 的 --max-upload-size 设置后重试。')
        throw error
      }
    } finally {
      if (converted?.temporaryDirectory) {
        await unlink(converted.path).catch(() => undefined)
        await rmdir(converted.temporaryDirectory).catch(() => undefined)
      }
      if (temporarySource) await unlink(source).catch(() => undefined)
    }
  })
  ipcMain.handle('ollama:status', async (_event, url: string, provider: LlmProvider = 'ollama') => ({ connected: true, models: await listLlmModels(url, provider) }))
  ipcMain.handle('ollama:generate', async (event, url: string, model: string, prompt: string, provider: LlmProvider = 'ollama', requestId?: string) => generateWithLlm(url, model, prompt, provider, requestId ? (update) => event.sender.send('llm:stream-update', requestId, update) : undefined))
  ipcMain.handle('llm:prompt-completion', async (_event, url: string, model: string, context: string, provider: LlmProvider = 'ollama') => {
    if (!model || typeof context !== 'string' || context.length > 50_000) throw new Error('请选择本地模型，并输入更短的场景指令。')
    return generatePromptCompletion(url, model, context, provider)
  })
  ipcMain.handle('video:ripple-chunk-source', async (_event, source: string, startFrame: number, sourceFrames: number, outputDirectory: string, ffmpegPath: string) => {
    if (!Number.isInteger(startFrame) || startFrame < 0 || !Number.isInteger(sourceFrames) || sourceFrames < 48 || sourceFrames > 480 || sourceFrames % 8 !== 0) throw new Error('请选择有效的 Ripple 分块范围。')
    const input = await resolveVideoSource(source)
    const temporaryInput = source.startsWith('minimax-media:') && new URL(source).hostname === 'comfy'
    try {
      const metadata = await probeClipVideoMetadata(input, ffmpegPath)
      if (startFrame / 24 >= metadata.duration) throw new Error('Ripple 分块的起点超出了源片段。')
      const folder = join(outputDirectory, 'LTX_Ripple', '_chunks')
      await mkdir(folder, { recursive: true })
      const output = join(folder, `source-${randomUUID()}.mp4`)
      const audioStreams = JSON.parse(await runFfprobe(ffmpegPath, ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=index', '-of', 'json', input])) as { streams?: unknown[] }
      const hasAudio = Boolean(audioStreams.streams?.length)
      const duration = sourceFrames / 24
      await runFfmpeg(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-i', input,
        ...(!hasAudio ? ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo'] : []),
        '-map', '0:v:0', '-map', hasAudio ? '0:a:0' : '1:a:0',
        '-vf', `fps=24,trim=start_frame=${startFrame}:end_frame=${startFrame + sourceFrames},tpad=stop_mode=clone:stop_duration=3,trim=end_frame=${sourceFrames},setpts=PTS-STARTPTS,pad=ceil(iw/2)*2:ceil(ih/2)*2`,
        '-af', `atrim=start=${startFrame / 24}:duration=${duration},asetpts=PTS-STARTPTS,apad,atrim=duration=${duration}`,
        '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', '24', '-fps_mode', 'cfr',
        '-c:a', 'aac', '-movflags', '+faststart', '-n', output,
      ]).catch(async error => { await unlink(output).catch(() => undefined); throw error })
      const prepared = await probeClipVideoMetadata(output, ffmpegPath)
      if (prepared.frameCount !== sourceFrames) { await unlink(output).catch(() => undefined); throw new Error(`Ripple 分块有 ${prepared.frameCount} 帧，应为 ${sourceFrames} 帧。请检查 FFmpeg 设置。`) }
      return output
    } finally { if (temporaryInput) await unlink(input).catch(() => undefined) }
  })
  ipcMain.handle('video:ripple-assemble', async (_event, clips: Array<{ source: string; sourceFrames: number; overlapFrames: number }>, originalSource: string, duration: number, width: number, height: number, blend: boolean, outputDirectory: string, ffmpegPath: string) => {
    if (!Array.isArray(clips) || clips.length < 2 || clips.length > 100 || !Number.isFinite(duration) || duration < 2 || duration > 300 || !Number.isInteger(width) || !Number.isInteger(height) || width < 256 || height < 256 || width > 2048 || height > 2048 || width % 32 || height % 32) throw new Error('请选择有效的 Ripple 分段与输出尺寸。')
    if (clips.some((clip, index) => !clip || typeof clip.source !== 'string' || !Number.isInteger(clip.sourceFrames) || clip.sourceFrames < 48 || clip.sourceFrames > 480 || clip.sourceFrames % 8 || !Number.isInteger(clip.overlapFrames) || clip.overlapFrames < 0 || clip.overlapFrames > 48 || (index === 0 ? clip.overlapFrames !== 0 : clip.overlapFrames >= clip.sourceFrames / 2))) throw new Error('Ripple 分段的长度或重叠无效。')
    const inputs: string[] = []
    const temporary: string[] = []
    try {
      for (const clip of clips) {
        const resolved = await resolveVideoSource(clip.source)
        inputs.push(resolved)
        if (clip.source.startsWith('minimax-media:') && new URL(clip.source).hostname === 'comfy') temporary.push(resolved)
      }
      const sourceInput = await resolveVideoSource(originalSource)
      inputs.push(sourceInput)
      if (originalSource.startsWith('minimax-media:') && new URL(originalSource).hostname === 'comfy') temporary.push(sourceInput)
      const filters: string[] = []
      let timeline = 0
      for (let index = 0; index < clips.length; index += 1) {
        const clip = clips[index]
        const clipDuration = clip.sourceFrames / 24
        const trim = !blend && index > 0 ? `trim=start=${clip.overlapFrames / 24}:duration=${clipDuration - clip.overlapFrames / 24}` : `trim=duration=${clipDuration}`
        // xfade needs a declared constant frame rate after trim and setpts;
        // placing fps earlier leaves FFmpeg reporting 1/0 and no output frames.
        filters.push(`[${index}:v]scale=${width}:${height}:flags=lanczos,format=yuv420p,${trim},setpts=PTS-STARTPTS,fps=24[v${index}]`)
        if (index === 0) timeline = clipDuration
      }
      let combined = 'v0'
      if (blend) {
        for (let index = 1; index < clips.length; index += 1) {
          const overlap = clips[index].overlapFrames / 24
          const next = `x${index}`
          filters.push(`[${combined}][v${index}]xfade=transition=fade:duration=${overlap}:offset=${(timeline - overlap).toFixed(6)}[${next}]`)
          combined = next
          timeline += clips[index].sourceFrames / 24 - overlap
        }
      } else {
        filters.push(`${clips.map((_, index) => `[v${index}]`).join('')}concat=n=${clips.length}:v=1:a=0[joined]`)
        combined = 'joined'
      }
      filters.push(`[${combined}]trim=duration=${duration},setpts=PTS-STARTPTS[vout]`)
      const folder = join(outputDirectory, 'LTX_Ripple')
      await mkdir(folder, { recursive: true })
      const name = `Ripple_Long_${randomUUID()}.mp4`
      const output = join(folder, name)
      await runFfmpeg(ffmpegPath, ['-hide_banner', '-loglevel', 'error', ...inputs.flatMap(input => ['-i', input]), '-filter_complex', filters.join(';'), '-map', '[vout]', '-map', `${clips.length}:a:0?`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', '24', '-c:a', 'aac', '-b:a', '192k', '-t', String(duration), '-movflags', '+faststart', '-n', output]).catch(async error => { await unlink(output).catch(() => undefined); throw error })
      const result = await stat(output)
      if (!result.size) throw new Error('Ripple 组装产出了空视频。')
      return { path: output, name }
    } finally { await Promise.all(temporary.map(path => unlink(path).catch(() => undefined))) }
  })
  ipcMain.handle('ollama:vision', async (_event, url: string, model: string, prompt: string, imagePaths: string[], provider: LlmProvider = 'ollama') => {
    const allowedImages = new Set(['.png', '.jpg', '.jpeg', '.webp'])
    const validPaths = [...new Set(imagePaths)].filter((filePath) => existsSync(filePath) && allowedImages.has(extname(filePath).toLowerCase())).slice(0, 6)
    const images: Array<{ base64: string; mime: string }> = []
    for (const filePath of validPaths) {
      const bytes = await readFile(filePath)
      if (bytes.length <= 25_000_000) {
        const extension = extname(filePath).toLowerCase()
        const mime = extension === '.png' ? 'image/png' : extension === '.webp' ? 'image/webp' : 'image/jpeg'
        images.push({ base64: bytes.toString('base64'), mime })
      }
    }
    if (!images.length) throw new Error('没有可供提示词助手读取的本地参考图。')
    const data = provider === 'lmstudio'
      ? await llmFetch(url, lmStudioPath(url, '/chat/completions'), provider, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, ...images.map((image) => ({ type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.base64}` } }))] }], stream: false, temperature: 0.45, max_tokens: 1800 }) }) as { choices?: Array<{ message?: { content?: string } }>; error?: { message?: string } | string }
      : await llmFetch(url, '/api/chat', provider, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt, images: images.map((image) => image.base64) }], stream: false, keep_alive: 0, think: false, options: { temperature: 0.45, num_predict: 1800 } }) }) as { message?: { content?: string }; error?: string }
    const answer = provider === 'lmstudio' ? finalOllamaAnswer(('choices' in data ? data.choices?.[0]?.message?.content : '') ?? '') : finalOllamaAnswer(('message' in data ? data.message?.content : '') ?? '')
    const error = 'error' in data ? data.error : undefined
    if (!answer) throw new Error(typeof error === 'string' ? error : error?.message || `${provider === 'lmstudio' ? 'LM Studio' : 'Ollama'} 无法识别所提供的参考图。请在设置中选择支持视觉的本地模型。`)
    return answer
  })
  ipcMain.handle('ollama:structured', async (event, url: string, model: string, prompt: string, schema: Record<string, unknown>, provider: LlmProvider = 'ollama', imagePaths: string[] = [], requestId?: string) => {
    const allowedImages = new Set(['.png', '.jpg', '.jpeg', '.webp'])
    const requestedPaths = imagePaths.slice(0, 6)
    const images: Array<{ base64: string; mime: string }> = []
    let totalImageBytes = 0
    for (const filePath of requestedPaths) {
      // Keep reference-to-pixel indexing intact: stop at the first invalid or
      // oversized source rather than silently shifting later images forward.
      if (!existsSync(filePath) || !allowedImages.has(extname(filePath).toLowerCase())) break
      const bytes = await readFile(filePath)
      if (bytes.length > 25_000_000 || totalImageBytes + bytes.length > 50_000_000) break
      totalImageBytes += bytes.length
      const extension = extname(filePath).toLowerCase()
      const mime = extension === '.png' ? 'image/png' : extension === '.webp' ? 'image/webp' : 'image/jpeg'
      images.push({ base64: bytes.toString('base64'), mime })
    }
    const path = provider === 'lmstudio' ? lmStudioPath(url, '/chat/completions') : '/api/chat'
    const payload = provider === 'lmstudio' ? { model, messages: [{ role: 'user', content: images.length ? [{ type: 'text', text: prompt }, ...images.map((image) => ({ type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.base64}` } }))] : prompt }], stream: Boolean(requestId), response_format: { type: 'json_schema', json_schema: { name: 'davai_video_studio_response', strict: true, schema } }, temperature: 0.2, max_tokens: requestId ? 1024 : 6000, ...(requestId ? { reasoning_effort: 'low' } : {}) } : {
        model,
        messages: [{ role: 'user', content: prompt, ...(images.length ? { images: images.map((image) => image.base64) } : {}) }],
        stream: Boolean(requestId),
        keep_alive: 0,
        ...(!requestId ? { think: false } : {}),
        format: schema,
        options: { temperature: 0.2, num_predict: 6000 },
      }
    const request = (body: unknown, onStream?: (update: LlmStreamUpdate) => void) => llmFetch(url, path, provider, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 600_000, onStream) as Promise<{ message?: { content?: string }; choices?: Array<{ message?: { content?: string } }>; error?: string | { message?: string } }>
    let data = await request(payload, requestId ? (update) => event.sender.send('llm:stream-update', requestId, update) : undefined)
    let content = finalOllamaAnswer(provider === 'lmstudio' ? data.choices?.[0]?.message?.content ?? '' : data.message?.content ?? '')
    // Reasoning models may exhaust a short live stream before producing JSON.
    // Retry the same grounded request without reasoning instead of losing the draft.
    if (requestId && !isJsonObject(content)) {
      const fallback = provider === 'lmstudio' ? { ...payload, stream: false, reasoning_effort: 'none', max_tokens: 6000 } : { ...payload, stream: false, think: false }
      data = await request(fallback)
      content = finalOllamaAnswer(provider === 'lmstudio' ? data.choices?.[0]?.message?.content ?? '' : data.message?.content ?? '')
    }
    if (!content) throw new Error(typeof data.error === 'string' ? data.error : data.error?.message || `${provider === 'lmstudio' ? 'LM Studio' : 'Ollama'} 返回了空的结构化响应。`)
    try { return JSON.parse(content) }
    catch { throw new Error(`${provider === 'lmstudio' ? 'LM Studio' : 'Ollama'} 返回的响应不是有效的 JSON。`) }
  })
  ipcMain.handle('file:data-url', async (_event, filePath: string) => {
    const extension = extname(filePath).toLowerCase()
    const mime = extension === '.png' ? 'image/png' : extension === '.webp' ? 'image/webp' : 'image/jpeg'
    return `data:${mime};base64,${(await readFile(filePath)).toString('base64')}`
  })
  ipcMain.handle('file:media-url', (_event, filePath: string) => {
    if (!existsSync(filePath) || !selectedMediaExtensions.has(extname(filePath).toLowerCase())) throw new Error('所选媒体不可用。')
    return `minimax-media://selected?path=${encodeURIComponent(filePath)}`
  })
  ipcMain.handle('media:validate', async (_event, files: Array<{ path?: unknown; kind?: unknown }>) => {
    if (!Array.isArray(files) || files.length > 16) throw new Error('一次最多校验 16 个媒体文件。')
    return Promise.all(files.map(async (file) => {
      const path = typeof file?.path === 'string' ? file.path : ''
      const kind = file?.kind === 'image' || file?.kind === 'video' || file?.kind === 'audio' ? file.kind : 'image'
      if (!path) return { path, valid: false, reason: '缺少文件路径。' }
      if (path.startsWith('minimax-media:')) return { path, valid: true }
      const extensions = kind === 'image' ? imageExtensions : kind === 'video' ? mediaExtensions : new Set(['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac'])
      if (!extensions.has(extname(path).toLowerCase())) return { path, valid: false, reason: `需要受支持的 ${kind} 文件。` }
      const details = await stat(path).catch(() => null)
      if (!details?.isFile() || details.size < 1) return { path, valid: false, reason: '文件缺失或为空。' }
      return { path, valid: true }
    }))
  })
  ipcMain.handle('video:metadata', async (_event, source: string, ffmpegPath: string) => {
    const input = await resolveVideoSource(source)
    return probeClipVideoMetadata(input, ffmpegPath)
  })
  ipcMain.handle('clip-master:frames', async (_event, source: string, frames: Array<{ index: number; role: 'start' | 'end' | 'frame' }>, outputDirectory: string, ffmpegPath: string, sourceName: string) => {
    if (!Array.isArray(frames) || !frames.length || frames.length > 100) throw new Error('请选择 1 到 100 帧进行保存。')
    const settings = await loadSettings()
    if (normalize(outputDirectory).toLowerCase() !== normalize(settings.clipMasterOutputDirectory).toLowerCase()) throw new Error('片段工坊的帧必须保存在配置的片段工坊输出文件夹内。')
    const input = await resolveVideoSource(source)
    const metadata = await probeClipVideoMetadata(input, ffmpegPath)
    if (frames.some((item) => !Number.isFinite(Number(item.index)) || Number(item.index) < 0 || Math.floor(Number(item.index)) >= metadata.frameCount)) throw new Error(`请选择 0 到 ${metadata.frameCount - 1} 之间的帧序号。`)
    const folder = join(outputDirectory, 'ClipMaster', clipMasterSlug(sourceName))
    await mkdir(folder, { recursive: true })
    const files: Array<{ path: string; name: string; index: number; role: 'start' | 'end' | 'frame' }> = []
    for (const item of frames) {
      const index = Math.max(0, Math.floor(Number(item.index)))
      if (!Number.isFinite(index)) continue
      const label = item.role === 'start' ? 'start_frame' : item.role === 'end' ? 'end_frame' : 'frame'
      const output = await nextClipMasterPath(folder, `${clipMasterSlug(sourceName)}_${label}_${String(index).padStart(4, '0')}`, 'png')
      await runFfmpeg(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-i', input, '-vf', `select=eq(n\\,${index})`, '-vsync', 'vfr', '-frames:v', '1', '-update', '1', '-y', output])
      const created = await stat(output).catch(() => null)
      if (!created?.size) throw new Error(`FFmpeg 未产出第 ${index} 帧。`)
      files.push({ path: output, name: basename(output), index, role: item.role })
    }
    return { folder, files }
  })
  ipcMain.handle('clip-master:choose-export-path', async (_event, outputDirectory: string, sourceName: string) => {
    const folder = join(outputDirectory, 'ClipMaster', clipMasterSlug(sourceName))
    const suggested = await nextClipMasterPath(folder, `${clipMasterSlug(sourceName)}_clipmaster`, 'mp4', true)
    const result = await dialog.showSaveDialog({
      title: '导出片段工坊视频',
      defaultPath: suggested,
      filters: [{ name: 'MP4 视频', extensions: ['mp4'] }],
    })
    return result.canceled || !result.filePath ? null : result.filePath
  })
  ipcMain.handle('clip-master:trim', async (_event, source: string, startFrame: number, endFrame: number, fps: number, outputPath: string, ffmpegPath: string) => {
    const start = Math.max(0, Math.floor(Number(startFrame))); const end = Math.max(start, Math.floor(Number(endFrame))); const requestedRate = Number(fps)
    if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(requestedRate) || requestedRate <= 0) throw new Error('请选择有效的帧范围与帧率。')
    if (!isAbsolute(outputPath) || extname(outputPath).toLowerCase() !== '.mp4') throw new Error('请选择有效的 .mp4 导出位置。')
    if (existsSync(outputPath)) throw new Error(`「${basename(outputPath)}」已存在。请选择新的带版本号的文件名，以免覆盖早前的导出。`)
    const input = await resolveVideoSource(source)
    const metadata = await probeClipVideoMetadata(input, ffmpegPath)
    if (end >= metadata.frameCount) throw new Error(`结束帧 ${end} 超出了该片段范围。最后一帧是 ${metadata.frameCount - 1}。`)
    const rate = metadata.fps
    const folder = dirname(outputPath); await mkdir(folder, { recursive: true })
    const duration = (end - start + 1) / rate
    const startSeconds = start / rate
    const endSeconds = startSeconds + duration
    const outputRate = Number.isInteger(rate) ? String(rate) : rate.toFixed(6)
    // select + setpts produces a frame-indexed CFR timeline. Do not combine
    // output -r with VFR fps_mode: newer FFmpeg rejects that contradictory pair.
    try {
      await runFfmpeg(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-i', input, '-vf', `select=between(n\\,${start}\\,${end}),setpts=N/${outputRate}/TB`, '-af', `atrim=start=${startSeconds}:end=${endSeconds},asetpts=PTS-STARTPTS`, '-t', duration.toFixed(6), '-map', '0:v:0', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', outputRate, '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-y', outputPath])
    } catch (error) {
      // A failed encode can leave a tiny, unusable MP4 behind. Remove only
      // that newly requested export so retrying the same save path is safe.
      await unlink(outputPath).catch(() => undefined)
      throw error
    }
    const created = await stat(outputPath).catch(() => null); if (!created?.size) throw new Error('FFmpeg 已执行完成，但未产出片段工坊导出文件。')
    return { path: outputPath, name: basename(outputPath), url: `minimax-media://local?path=${encodeURIComponent(outputPath)}`, folder, frameCount: end - start + 1, duration }
  })
  ipcMain.handle('video:frame', async (_event, source: string, position: number | 'last', outputDirectory: string, ffmpegPath: string) => {
    const input = await resolveVideoSource(source)
    const framesDirectory = join(outputDirectory, 'DavAi Video Studio Frames')
    await mkdir(framesDirectory, { recursive: true })
    const label = position === 'last' ? 'last' : `at_${Math.max(0, position).toFixed(2).replace('.', '-')}`
    const name = `frame_${label}_${Date.now()}.png`
    const output = join(framesDirectory, name)
    if (position === 'last') {
      const metadata = await probeClipVideoMetadata(input, ffmpegPath)
      const lastFrame = Math.max(0, metadata.frameCount - 1)
      await runFfmpeg(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-i', input, '-map', '0:v:0', '-vf', `select=eq(n\\,${lastFrame})`, '-vsync', 'vfr', '-frames:v', '1', '-update', '1', '-y', output])
    } else {
      await runFfmpeg(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-ss', String(Math.max(0, position)), '-i', input, '-map', '0:v:0', '-frames:v', '1', '-update', '1', '-y', output])
    }
    const extracted = await stat(output).catch(() => null)
    if (!extracted?.size) throw new Error('FFmpeg 已执行完成，但未产出帧。请检查片段是否包含视频流。')
    return { path: output, name }
  })
  ipcMain.handle('video:thumbnail', async (_event, source: string, ffmpegPath: string) => {
    // A completed render may only have a guarded ComfyUI URL when its output
    // directory differs from the configured local folder.
    const remote = source.startsWith('minimax-media:') && new URL(source).hostname === 'comfy'
    const localInput = remote ? null : await resolveVideoSource(source)
    const sourceStat = localInput ? await stat(localInput) : null
    const root = join(app.getPath('userData'), 'video-thumbnails')
    await mkdir(root, { recursive: true })
    const key = createHash('sha256').update(`v2|${localInput ?? source}|${sourceStat?.size ?? ''}|${sourceStat?.mtimeMs ?? ''}`).digest('hex')
    const output = join(root, `${key}.jpg`)
    if (!existsSync(output)) {
      const temporary = join(root, `${key}-${randomUUID()}.jpg`)
      let input: string | null = localInput
      try {
        if (!input) input = await resolveVideoSource(source)
        const videoInput = input
        const metadata = await probeClipVideoMetadata(videoInput, ffmpegPath).catch(() => null)
        const position = metadata?.duration ? Math.min(2, metadata.duration / 3) : 0.2
        const extract = (at: number) => runFfmpeg(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-ss', String(at), '-i', videoInput, '-map', '0:v:0', '-frames:v', '1', '-vf', 'scale=480:270:force_original_aspect_ratio=decrease:force_divisible_by=2', '-q:v', '4', '-y', temporary])
        await extract(position).catch(() => extract(0))
        if (!(await stat(temporary)).size) throw new Error('FFmpeg 未创建缩略图。')
        await rename(temporary, output).catch(async (error) => { if (!existsSync(output)) throw error })
      } finally {
        await unlink(temporary).catch(() => undefined)
        if (remote && input) await unlink(input).catch(() => undefined)
      }
    }
    return `minimax-media://thumbnail?path=${encodeURIComponent(output)}&v=2`
  })
  ipcMain.handle('video:frames', async (_event, source: string, positions: number[], outputDirectory: string, ffmpegPath: string) => {
    if (!Array.isArray(positions) || positions.length === 0 || positions.length > 100 || positions.some((position) => !Number.isFinite(position) || position < 0)) {
      throw new Error('请选择 1 到 100 个有效的帧书签。')
    }
    const input = await resolveVideoSource(source)
    const framesDirectory = join(outputDirectory, 'DavAi Video Studio Frames')
    await mkdir(framesDirectory, { recursive: true })
    const batchId = Date.now()
    const outputs: Array<{ path: string; name: string }> = []
    for (let index = 0; index < positions.length; index += 1) {
      const position = positions[index]
      const label = `at_${position.toFixed(2).replace('.', '-')}`
      const name = `frame_${label}_${batchId}_${index + 1}.png`
      const output = join(framesDirectory, name)
      await runFfmpeg(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-ss', String(position), '-i', input, '-map', '0:v:0', '-frames:v', '1', '-update', '1', '-y', output])
      const extracted = await stat(output).catch(() => null)
      if (!extracted?.size) throw new Error(`FFmpeg 未产出 ${position.toFixed(3)} 秒处的书签帧。`)
      outputs.push({ path: output, name })
    }
    return outputs
  })
  ipcMain.handle('video:trim', async (_event, source: string, start: number, end: number, outputDirectory: string, ffmpegPath: string) => {
    const input = await resolveVideoSource(source)
    const from = Number(start)
    const to = Number(end)
    const length = to - from
    if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || length < 2 || length > 15) {
      throw new Error('参考片段的长度必须在 2 到 15 秒之间。')
    }
    const directory = join(outputDirectory, 'DavAi Video Studio Reference Clips')
    await mkdir(directory, { recursive: true })
    const name = `Reference_Clip_${Date.now()}.mp4`
    const output = join(directory, name)
    await runFfmpeg(ffmpegPath, [
      '-hide_banner', '-loglevel', 'error', '-ss', from.toFixed(3), '-i', input, '-t', length.toFixed(3),
      '-map', '0:v:0', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
      '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-y', output,
    ])
    const created = await stat(output).catch(() => null)
    if (!created?.size) throw new Error('FFmpeg 已执行完成，但未产出参考片段。')
    return { path: output, name }
  })
  ipcMain.handle('clip-master:splice', async (_event, clips: Array<{ source: string; startFrame: number; endFrame: number }>, outputDirectory: string, ffmpegPath: string) => {
    if (!Array.isArray(clips) || !clips.length || clips.length > 100) throw new Error('请选择 1 到 100 个分段。')
    const temporary: string[] = []
    const directory = join(outputDirectory, 'ClipMaster')
    await mkdir(directory, { recursive: true })
    const output = join(directory, `Sequence_${randomUUID()}.mp4`)
    try {
      let target: ClipVideoMetadata | undefined
      for (const clip of clips) {
        const input = await resolveVideoSource(clip.source)
        const meta = await probeClipVideoMetadata(input, ffmpegPath)
        if (!Number.isInteger(clip.startFrame) || !Number.isInteger(clip.endFrame) || clip.startFrame < 0 || clip.endFrame < clip.startFrame || clip.endFrame >= meta.frameCount) throw new Error('分段帧范围无效。')
        target ??= meta
        const duration = (clip.endFrame - clip.startFrame + 1) / meta.fps
        const audio = JSON.parse(await runFfprobe(ffmpegPath, ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=index', '-of', 'json', input])) as { streams?: unknown[] }
        const segment = join(app.getPath('temp'), `davai-segment-${randomUUID()}.mp4`)
        temporary.push(segment)
        const width = Math.ceil(target.width / 2) * 2, height = Math.ceil(target.height / 2) * 2
        const args = ['-hide_banner', '-loglevel', 'error', '-i', input]
        if (!audio.streams?.length) args.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo')
        args.push('-vf', `trim=start_frame=${clip.startFrame}:end_frame=${clip.endFrame + 1},setpts=PTS-STARTPTS,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${target.fps}`, '-af', audio.streams?.length ? `atrim=start=${clip.startFrame / meta.fps}:duration=${duration},asetpts=PTS-STARTPTS,apad` : 'anull', '-map', '0:v:0', '-map', audio.streams?.length ? '0:a:0' : '1:a:0', '-t', String(duration), '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-video_track_timescale', '90000', '-y', segment)
        await runFfmpeg(ffmpegPath, args)
      }
      const list = join(app.getPath('temp'), `davai-sequence-${randomUUID()}.txt`)
      await writeFile(list, temporary.map(path => `file '${path.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'))
      temporary.push(list)
      await runFfmpeg(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', '-n', output])
      return { path: output, url: `minimax-media://local?path=${encodeURIComponent(output)}` }
    } catch (error) { await unlink(output).catch(() => undefined); throw error }
    finally { await Promise.all(temporary.map(path => unlink(path).catch(() => undefined))) }
  })
  ipcMain.handle('video:join', async (_event, clips: Array<{ source: string; start?: number; end?: number }>, outputDirectory: string, ffmpegPath: string) => {
    if (!Array.isArray(clips) || clips.length < 2) throw new Error('请至少添加两个片段再合并。')
    const inputs = await Promise.all(clips.map((clip) => resolveVideoSource(clip.source)))
    const directory = join(outputDirectory, 'video')
    await mkdir(directory, { recursive: true })
    const listPath = join(app.getPath('temp'), `minimax-concat-${randomUUID()}.txt`)
    const escapePath = (path: string) => path.replace(/\\/g, '/').replace(/'/g, "'\\''")
    const list = inputs.map((path, index) => {
      const clip = clips[index]
      return [`file '${escapePath(path)}'`, clip.start && clip.start > 0 ? `inpoint ${clip.start}` : '', clip.end && clip.end > (clip.start ?? 0) ? `outpoint ${clip.end}` : ''].filter(Boolean).join('\n')
    }).join('\n')
    await writeFile(listPath, list, 'utf8')
    const output = join(directory, `MiniMax_Joined_${Date.now()}.mp4`)
    await runFfmpeg(ffmpegPath, ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-map', '0', '-c', 'copy', '-movflags', '+faststart', output])
    return { path: output, url: `minimax-media://local?path=${encodeURIComponent(output)}` }
  })
  ipcMain.handle('rife:status', async () => {
    const executable = await findRifeExecutable()
    return { installed: Boolean(executable), executable: executable ?? undefined }
  })
  ipcMain.handle('rife:install', async () => {
    try {
      const root = rifeDirectory()
      await mkdir(root, { recursive: true })
      const archive = join(root, 'rife-ncnn-vulkan-windows.zip')
      const response = await fetch(RIFE_RELEASE_URL)
      if (!response.ok) throw new Error(`官方 RIFE 下载失败（${response.status}）。`)
      await writeFile(archive, Buffer.from(await response.arrayBuffer()))
      await runTool('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Expand-Archive -LiteralPath '${archive.replace(/'/g, "''")}' -DestinationPath '${root.replace(/'/g, "''")}' -Force`], 'RIFE 安装')
      const executable = await findRifeExecutable()
      if (!executable) throw new Error('RIFE 已解压，但未找到其中的 Windows 可执行文件。')
      return { installed: true, executable }
    } catch (error) { return { installed: false, error: error instanceof Error ? error.message : String(error) } }
  })
  ipcMain.handle('rife:interpolate', async (_event, source: string, outputDirectory: string, ffmpegPath: string, mode: 'fps-2x' | 'slow-motion') => {
    const executable = await findRifeExecutable()
    if (!executable) throw new Error('尚未安装 RIFE。请先在片段编辑器中安装。')
    const input = await resolveVideoSource(source)
    const id = String(Date.now())
    const working = join(outputDirectory, 'DavAi Video Studio RIFE', id)
    const frames = join(working, 'frames')
    const interpolated = join(working, 'interpolated')
    await mkdir(frames, { recursive: true }); await mkdir(interpolated, { recursive: true })
    await runFfmpeg(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-i', input, '-vf', 'fps=24', '-vsync', '0', '-start_number', '0', '-y', join(frames, '%08d.png')])
    const frameCount = (await readdir(frames)).filter((file) => /\.png$/i.test(file)).length
    if (frameCount < 2) throw new Error('RIFE 需要至少包含两个已解码帧的片段。')
    await runTool(executable, ['-i', frames, '-o', interpolated, '-n', String(frameCount * 2 - 1), '-m', join(dirname(executable), 'models', 'rife-v4.6')], 'RIFE 光流插值')
    const outputRoot = join(outputDirectory, 'DavAi Video Studio RIFE')
    await mkdir(outputRoot, { recursive: true })
    const output = join(outputRoot, `RIFE_${mode === 'slow-motion' ? 'Cinematic_Slow_Motion' : '48fps'}_${id}.mp4`)
    const outputFps = mode === 'slow-motion' ? '24' : '48'
    await runFfmpeg(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-framerate', outputFps, '-start_number', '0', '-i', join(interpolated, '%08d.png'), '-map', '0:v:0', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', '-y', output])
    const created = await stat(output).catch(() => null)
    if (!created?.size) throw new Error('RIFE 已执行完成，但未产出视频。')
    return { path: output, url: `minimax-media://local?path=${encodeURIComponent(output)}` }
  })
  ipcMain.handle('shell:show-output', async (_event, outputPath: string) => {
    // A file the user has since moved away must not come back as a same-named
    // directory; only extensionless targets keep the create-then-reveal path.
    if (!existsSync(outputPath)) {
      if (extname(outputPath)) return
      await mkdir(outputPath, { recursive: true })
    }
    const { shell } = await import('electron')
    shell.showItemInFolder(join(outputPath, '.'))
  })
  ipcMain.handle('media:delete', async (_event, input: unknown) => {
    const settings = await loadSettings()
    const { roots, comfyRootUnavailable } = await trustedMediaOutputRoots(settings)
    return deleteMedia(input, {
      outputRoots: roots,
      thumbnailRoot: join(app.getPath('userData'), 'video-thumbnails'),
      comfyRootUnavailable,
      platform: process.platform,
    }, {
      exists: existsSync,
      stat: async (path) => {
        const info = await stat(path)
        return { size: info.size, mtimeMs: info.mtimeMs, isFile: info.isFile() }
      },
      realpath: async (path) => await realpath(path),
      trashItem: async (path) => {
        const { shell } = await import('electron')
        await shell.trashItem(path)
      },
      unlink: async (path) => { await unlink(path) },
    })
  })
  void createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow()
  })
}).catch((error) => {
  dialog.showErrorBox('DavAi Video Studio 启动失败', `窗口打开前启动失败：\n\n${error instanceof Error ? error.stack ?? error.message : String(error)}\n\n应用即将关闭。`)
  app.quit()
})

app.on('window-all-closed', () => {
  lanServer?.close()
  if (process.platform !== 'darwin') app.quit()
})
