// The mmh3 recipes: how a DavAi H3 tier becomes a set of mmh3 server form
// fields. mmh3 has its own native recipes and its own scheduler grid, so a
// tier here is not the ComfyUI graph with different numbers — it is a
// different engine's settings, and the UI labels it as such.
//
// The engine publishes its own recipes (GET /v1/recipes) whose option keys
// ARE the multipart field names; this local table mirrors the server's
// fasth3/turbo/turbo8/turbo8-544p/pdmd entries for when the engine is
// unreachable, and the canvas pairing lives with the tier itself.

export type Mmh3RecipeId = 'off' | 'turbo4' | 'turbo4-lora' | 'turbo8' | 'turbo8-544p' | 'turbo8-any' | 'pih3' | 'pih3-dwd' | 'pih3-4step' | 'pih3-dwd-4step' | 'fast' | 'pdmd'

export type Mmh3Target = 'main' | 'fast'

export type Mmh3FieldValue = string | number

export type Mmh3Recipe = {
  id: Mmh3RecipeId
  label: string
  /** A note that belongs to this engine only, shown next to the recipe. */
  badge?: string
  target: Mmh3Target
  fields: Record<string, Mmh3FieldValue>
}

export const MMH3_RECIPES: Mmh3RecipeId[] = ['off', 'turbo4', 'turbo4-lora', 'turbo8', 'turbo8-544p', 'turbo8-any', 'pih3', 'pih3-dwd', 'pih3-4step', 'pih3-dwd-4step', 'fast', 'pdmd']

/** What the recipe picker holds: follow the quality preset, or one explicit recipe. */
export type Mmh3RecipeChoice = 'auto' | Mmh3RecipeId

export const MMH3_RECIPE_CHOICES: Mmh3RecipeChoice[] = ['auto', ...MMH3_RECIPES]

export const MMH3_RECIPE_LABELS: Record<Mmh3RecipeId, string> = {
  off: '标准（按所选步数）',
  turbo4: 'Turbo 4（FastH3 patch）',
  'turbo4-lora': 'Turbo 4（lightx2v 同权重）',
  turbo8: 'Turbo 8（768p · lightx2v）',
  'turbo8-544p': 'Turbo 8（544p · lightx2v）',
  'turbo8-any': 'Turbo 8 · 任意画幅（实验）',
  pih3: 'pi-H3 2 步（VAE）',
  'pih3-dwd': 'pi-H3 2 步 · DWD（最快）',
  'pih3-4step': 'pi-H3 4 步（VAE）',
  'pih3-dwd-4step': 'pi-H3 4 步 · DWD',
  fast: '极速 8 步（fastvideo DiT）',
  pdmd: 'PDMD 2 步（mmh3 专属）',
}

export const MMH3_FASTH3_PATCH = 'minimax_h3_fasth3_vsa_datafree_patch_rank64.safetensors'
export const MMH3_TURBO4_LORA = 'minimax_h3_fl2v_turbo_4step_v1.2_768p_comfyui_bf16.safetensors'
export const MMH3_TURBO8_LORA = 'minimax_h3_fl2v_turbo_8step_v1.0_768p_comfyui_bf16.safetensors'
export const MMH3_TURBO8_544P_LORA = 'minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors'
export const MMH3_PDMD_LORA = 'minimax_h3_pdmd_2step_lora_rank128_bf16.safetensors'
export const MMH3_PIH3_2STEP_PATCH = 'minimax_h3_pih3_2step.safetensors'
export const MMH3_PIH3_2STEP_DWD = 'minimax_h3_pih3_2step_dwd.safetensors'
export const MMH3_PIH3_4STEP_PATCH = 'minimax_h3_pih3_4step.safetensors'
export const MMH3_PIH3_4STEP_DWD = 'minimax_h3_pih3_4step_dwd.safetensors'

/** The canvases the turbo8 family was trained on; the shift pairs with the canvas. */
export const MMH3_TURBO8_CANVAS: Record<'turbo8' | 'turbo8-544p', { width: number; height: number }> = {
  turbo8: { width: 1344, height: 768 },
  'turbo8-544p': { width: 960, height: 544 },
}

export type Mmh3RecipeOptions = {
  steps?: number
  shiftVideo?: number
  shiftAudio?: number
  seed?: number
}

function shiftFields(options: Mmh3RecipeOptions) {
  return {
    'shift-video': String(options.shiftVideo ?? 12),
    'shift-audio': String(options.shiftAudio ?? 3),
  }
}

/**
 * The fields a tier sends to mmh3. The sampler and the schedule are left to
 * mmh3's own defaults (euler over the uniform sigma grid) for every tier, so
 * the tiers differ only where their weights differ.
 */
export function mmh3VideoRecipe(id: Mmh3RecipeId, options: Mmh3RecipeOptions = {}): Mmh3Recipe {
  const steps = Math.max(1, Math.round(Number(options.steps) || 30))
  const shift = shiftFields(options)
  switch (id) {
    case 'turbo4':
      // The server's fasth3 recipe: the VSA gate rides on the patch itself, no
      // explicit attention field; precision comes along per the server table.
      return {
        id,
        label: MMH3_RECIPE_LABELS[id],
        target: 'main',
        fields: {
          patch: MMH3_FASTH3_PATCH,
          steps: 4,
          'attention-precision': 'int8-fp8',
          ...shift,
        },
      }
    case 'turbo4-lora':
      // The server's turbo recipe: the 768p 4-step LoRA was trained at video
      // shift 6 / audio shift 3 on the 1344x768 canvas, sol attention.
      return {
        id,
        label: MMH3_RECIPE_LABELS[id],
        badge: '对照',
        target: 'main',
        fields: {
          lora: MMH3_TURBO4_LORA,
          steps: 4,
          attention: 'sol',
          'attention-precision': 'int8-fp8',
          'sparse-start': 0,
          'shift-video': String(options.shiftVideo ?? 6),
          'shift-audio': String(options.shiftAudio ?? 3),
        },
      }
    case 'turbo8':
      // The server's turbo8 recipe: the 768p 8-step LoRA pairs shift 6/3 with
      // the 1344x768 canvas it was trained on — never the 544p file here.
      return {
        id,
        label: MMH3_RECIPE_LABELS[id],
        target: 'main',
        fields: {
          lora: MMH3_TURBO8_LORA,
          steps: 8,
          attention: 'sol',
          'attention-precision': 'int8-fp8',
          'sparse-start': 0,
          'shift-video': String(options.shiftVideo ?? 6),
          'shift-audio': String(options.shiftAudio ?? 3),
        },
      }
    case 'turbo8-544p':
      // The server's turbo8-544p recipe: the 544p mixed-aspect variant keeps
      // its own training shift 12/3 on the 960x544 canvas.
      return {
        id,
        label: MMH3_RECIPE_LABELS[id],
        target: 'main',
        fields: {
          lora: MMH3_TURBO8_544P_LORA,
          steps: 8,
          attention: 'sol',
          'attention-precision': 'int8-fp8',
          'sparse-start': 0,
          ...shift,
        },
      }
    case 'turbo8-any':
      // The experimental tier: the 544p mixed-aspect LoRA run on whatever
      // canvas the draft holds. It is trained on 960x544 but on a mix of
      // aspect ratios, which measured far more stable on an untrained canvas
      // than the 768p variant (same seed, 1056x608, 124 frames: per-frame
      // motion stdev 0.66 vs 1.13, worst spike 4.26 vs 6.05, both ~4.2x faster
      // than the standard recipe). Still experimental: the motion coherence
      // stays measurably below the standard recipe's (stdev 0.43), so this
      // tier is for draft-speed renders, not finals. Sol attention measured
      // effective off the trained canvas too (attend 3.5 s/step vs dense 12.1).
      return {
        id,
        label: MMH3_RECIPE_LABELS[id],
        badge: '实验',
        target: 'main',
        fields: {
          lora: MMH3_TURBO8_544P_LORA,
          steps: 8,
          attention: 'sol',
          'attention-precision': 'int8-fp8',
          'sparse-start': 0,
          ...shift,
        },
      }
    case 'pih3':
      // Lakonik's pi-H3 two-step student: the patch rides on the FL2VA DiT
      // and the video VAE decodes. The engine publishes no recipe entry for
      // it, so this local table is the only source; the schedule is the
      // engine's own pih3 grid (steps must be 2 or 4), Euler, shift 12/3.
      return {
        id,
        label: MMH3_RECIPE_LABELS[id],
        target: 'main',
        fields: {
          schedule: 'pih3',
          steps: 2,
          patch: MMH3_PIH3_2STEP_PATCH,
          attention: 'sol',
          'attention-precision': 'int8-fp8',
          'sparse-start': 0,
          ...shift,
        },
      }
    case 'pih3-dwd':
      // The same student with the DiT-side pixel refiner: the final step's
      // features go straight to RGB, skipping the video VAE decode. The
      // engine refuses --dwd on a request that carries references, first or
      // last frames, keyframes or draft steps — the callers gate on that, so
      // this tier is only offered where those are absent.
      return {
        id,
        label: MMH3_RECIPE_LABELS[id],
        badge: 'DWD',
        target: 'main',
        fields: {
          schedule: 'pih3',
          steps: 2,
          dwd: MMH3_PIH3_2STEP_DWD,
          attention: 'sol',
          'attention-precision': 'int8-fp8',
          'sparse-start': 0,
          ...shift,
        },
      }
    case 'pih3-4step':
      // The four-step student of the same distillation: more denoising steps
      // than the two-step one, so the same engine pih3 grid (steps must be
      // 2 or 4) with the 4-step patch and the video VAE decoding.
      return {
        id,
        label: MMH3_RECIPE_LABELS[id],
        target: 'main',
        fields: {
          schedule: 'pih3',
          steps: 4,
          patch: MMH3_PIH3_4STEP_PATCH,
          attention: 'sol',
          'attention-precision': 'int8-fp8',
          'sparse-start': 0,
          ...shift,
        },
      }
    case 'pih3-dwd-4step':
      // The four-step student with the DiT-side pixel refiner, subject to the
      // same engine rule as the two-step DWD: no references, first or last
      // frames, keyframes or draft steps — the callers gate on that.
      return {
        id,
        label: MMH3_RECIPE_LABELS[id],
        badge: 'DWD',
        target: 'main',
        fields: {
          schedule: 'pih3',
          steps: 4,
          dwd: MMH3_PIH3_4STEP_DWD,
          attention: 'sol',
          'attention-precision': 'int8-fp8',
          'sparse-start': 0,
          ...shift,
        },
      }
    case 'fast':
      // The whole DiT is pinned on the second mmh3 instance, which is why this
      // tier is a different target and not just another set of fields.
      return {
        id,
        label: MMH3_RECIPE_LABELS[id],
        badge: '第二实例',
        target: 'fast',
        fields: { steps: 8, attention: 'dense', 'attention-precision': 'int8-fp8', ...shift },
      }
    case 'pdmd':
      // The server's pdmd recipe; the DavAi table used to omit
      // attention-precision, which the server recipe now settles for good.
      return {
        id,
        label: MMH3_RECIPE_LABELS[id],
        badge: 'mmh3 专属',
        target: 'main',
        fields: {
          lora: MMH3_PDMD_LORA,
          steps: 2,
          attention: 'sol',
          'attention-precision': 'int8-fp8',
          'sparse-start': 0,
          ...shift,
        },
      }
    case 'off':
    default:
      return {
        id: 'off',
        label: MMH3_RECIPE_LABELS.off,
        target: 'main',
        fields: { sampler: 'euler', schedule: 'uniform', steps, ...shift },
      }
  }
}

/** The steps a recipe pins in its own fields, or null when it has none — the
 *  standard recipe runs whatever the user picked, every other tier's step
 *  count is part of its weights and the UI shows that number locked. */
export function mmh3RecipeSteps(tier: Mmh3RecipeId): number | null {
  if (tier === 'off') return null
  const fields = mmh3VideoRecipe(tier).fields
  return typeof fields.steps === 'number' ? fields.steps : null
}

/** Which turbo8 tier a canvas gets, or null where the tier is not offered. */
export function turbo8RecipeForCanvas(width: number, height: number): 'turbo8' | 'turbo8-544p' | null {
  const canvas = MMH3_TURBO8_CANVAS
  if (width === canvas.turbo8.width && height === canvas.turbo8.height) return 'turbo8'
  if (width === canvas['turbo8-544p'].width && height === canvas['turbo8-544p'].height) return 'turbo8-544p'
  return null
}

/**
 * The tier a canvas gets. turbo8 exists only on the two canvases it was
 * trained on — 1344×768 and 960×544 — and every other canvas falls back to
 * the standard recipe instead of running the wrong weights. The experimental
 * turbo8-any tier is the deliberate exception: it carries the mixed-aspect
 * 544p LoRA onto whatever canvas the draft holds, and it never re-aims
 * because the point of the tier is to run where turbo8 does not.
 */
export function mmh3TierForCanvas(tier: Mmh3RecipeId, width: number, height: number): Mmh3RecipeId {
  if (tier === 'turbo8-any') return tier
  if (tier !== 'turbo8') return tier
  return turbo8RecipeForCanvas(width, height) ?? 'off'
}

/** The canvas a tier was trained on, when the tier has one. */
export function mmh3TierCanvas(tier: Mmh3RecipeId): { width: number; height: number } | null {
  if (tier === 'turbo8' || tier === 'turbo8-544p') return MMH3_TURBO8_CANVAS[tier]
  return null
}

/** The defaults one picture model of the mmh3 registry takes. */
export type Mmh3ImageModelDefaults = {
  name: string
  steps: number
  width: number
  height: number
  edit: boolean
  /** The canvas bounds the registry holds a picture of this model to. */
  resolutions: { min_area: number; max_area: number; multiple: number }
}

/** The picture models the mmh3 registry holds, mirrored for an engine that
 *  cannot be asked (or one too old to serve /v1/models): the server's own
 *  answer owns the live list, this table only fills an offline picker — the
 *  same arrangement the recipe table above has with /v1/recipes. Each name is
 *  the one the server's recipes answer carries as `id` and a picture form
 *  names in its `model` field. */
export const MMH3_IMAGE_MODEL_FALLBACK: Mmh3ImageModelDefaults[] = [
  { name: 'h3-image', steps: 6, width: 2048, height: 2048, edit: true, resolutions: { min_area: 4_194_304, max_area: 16_777_216, multiple: 32 } },
  { name: 'z-image-turbo', steps: 8, width: 1024, height: 1024, edit: false, resolutions: { min_area: 262_144, max_area: 4_194_304, multiple: 16 } },
]

/** The defaults of one named picture model: the engine's own answer when it
 *  listed the name, the local mirror for a name it did not (or could not be
 *  asked about), and null when neither side knows the name — a request naming
 *  it would be refused by the engine, so the caller should not pretend. */
export function mmh3ImageModelDefaults(name: string, models: readonly Mmh3ImageModelDefaults[]): Mmh3ImageModelDefaults | null {
  return models.find((model) => model.name === name)
    ?? MMH3_IMAGE_MODEL_FALLBACK.find((model) => model.name === name)
    ?? null
}

/** The sides z-image-turbo takes, as the engine itself states them: a request
 *  with a side outside this range is refused outright — the engine does not
 *  scale it — and so is a side off the pixel grid. */
const Z_IMAGE_TURBO_SIDE_RANGE = { min: 512, max: 2048 } as const

/**
 * The one line the picker shows when the chosen canvas sits outside a picture
 * model's registered bounds, or null when it fits. A warning, not a gate: the
 * engine stays the authority and its own error still surfaces if the user goes
 * ahead. What the engine does with an untakeable canvas is the model's own
 * rule, so the wording is per model:
 *
 * - z-image-turbo refuses a canvas it cannot take — a side outside 512–2048,
 *   or one off the 16-pixel grid — and the note says so.
 * - h3-image samples on a canvas of at least its minimum area at the same
 *   aspect, with sides rounded to multiples of 32, and saves the picture at
 *   the requested size regardless; nothing is enforced above the maximum, so
 *   nothing is claimed about it either.
 * - a name the table does not know gets its registered bounds and no claim
 *   about behavior.
 */
export function mmh3ImageCanvasNotice(model: Pick<Mmh3ImageModelDefaults, 'name' | 'resolutions'>, width: number, height: number): string | null {
  const bounds = model.resolutions
  const side = (value: number) => Math.max(1, Math.round(value))
  const [canvasWidth, canvasHeight] = [side(width), side(height)]
  if (model.name === 'z-image-turbo') {
    const outOfRange = canvasWidth < Z_IMAGE_TURBO_SIDE_RANGE.min || canvasWidth > Z_IMAGE_TURBO_SIDE_RANGE.max
      || canvasHeight < Z_IMAGE_TURBO_SIDE_RANGE.min || canvasHeight > Z_IMAGE_TURBO_SIDE_RANGE.max
    const offGrid = canvasWidth % bounds.multiple !== 0 || canvasHeight % bounds.multiple !== 0
    if (!outOfRange && !offGrid) return null
    const reasons = [
      ...(outOfRange ? [`边长超出 ${Z_IMAGE_TURBO_SIDE_RANGE.min}–${Z_IMAGE_TURBO_SIDE_RANGE.max}`] : []),
      ...(offGrid ? [`边长不是 ${bounds.multiple} 的倍数`] : []),
    ]
    return `z-image-turbo 只接受 ${Z_IMAGE_TURBO_SIDE_RANGE.min}–${Z_IMAGE_TURBO_SIDE_RANGE.max} 之间、${bounds.multiple} 像素倍数的边长，不做缩放；当前 ${canvasWidth}×${canvasHeight} ${reasons.join('、')}，引擎会拒绝该请求。`
  }
  if (model.name === 'h3-image') {
    const reasons = [
      ...(canvasWidth * canvasHeight < bounds.min_area ? [`面积低于其最小采样面积 ${bounds.min_area} 像素`] : []),
      ...(canvasWidth % bounds.multiple !== 0 || canvasHeight % bounds.multiple !== 0 ? [`边长不是 ${bounds.multiple} 的倍数`] : []),
    ]
    if (!reasons.length) return null
    return `h3-image 会在不小于 ${bounds.min_area} 像素、边长取整到 ${bounds.multiple} 的画布上按所选比例采样，成图仍按所选 ${canvasWidth}×${canvasHeight} 保存；当前请求${reasons.join('、')}。`
  }
  const fits = canvasWidth * canvasHeight >= bounds.min_area && canvasWidth * canvasHeight <= bounds.max_area
    && canvasWidth % bounds.multiple === 0 && canvasHeight % bounds.multiple === 0
  if (fits) return null
  return `${model.name} 的画幅范围是 ${bounds.min_area}–${bounds.max_area} 像素面积、边长为 ${bounds.multiple} 的倍数；当前 ${canvasWidth}×${canvasHeight} 超出范围，引擎会按该模型自己的规则处理。`
}

/** The fields an image request sends to mmh3. The model goes in only when the
 *  request names one — a request without it runs the server's --image-model
 *  default — and the steps go in only when something said them, so the
 *  server's own per-model default is what a nameless request runs with. */
export function mmh3ImageFields(options: { model?: string; width?: number; height?: number; steps?: number; seed?: number }) {
  const fields: Record<string, Mmh3FieldValue> = {}
  if (options.model) fields.model = options.model
  if (options.width) fields.width = Math.round(options.width)
  if (options.height) fields.height = Math.round(options.height)
  if (options.steps !== undefined) fields.steps = Math.max(1, Math.round(Number(options.steps) || 1))
  if (options.seed !== undefined) fields.seed = Math.round(options.seed)
  return fields
}

/** The recipe a DavAi turbo tier maps to, for the tiers the two engines share. */
export function recipeForTurbo(turbo: string): Mmh3RecipeId {
  if (turbo === '4') return 'turbo4'
  if (turbo === '8') return 'turbo8'
  if (turbo === 'fast') return 'fast'
  return 'off'
}
