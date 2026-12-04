// The notices an mmh3 workspace shows when what the user chose is not what
// will run.
//
// mmh3's turbo8 family is trained on two canvases, so the tier that reaches
// the request can differ from the one chosen: on 960×544 it pairs to the 544p
// variant (the intended mapping, not a fallback), and on any other canvas it
// falls back to the standard recipe. The notice says which one actually
// happened — it lives here, outside the component, so the wording is a pure
// function the gates can pin. The same goes for a picture-model name neither
// the engine nor the standing mirror knows.

import { MMH3_RECIPE_LABELS, type Mmh3RecipeId } from './mmh3Recipe'

/**
 * The canvases the turbo8 family runs on, as the picker names them.
 */
export const MMH3_TURBO8_CANVASES = '1344×768 与 960×544'

/**
 * The pairing notice for one submit, or null when the chosen tier reached the
 * request unchanged. `wantedTier` is what the user picked, `tier` what
 * `mmh3TierForCanvas` resolved for the submitted canvas.
 */
export function mmh3TierNotice(wantedTier: Mmh3RecipeId, tier: Mmh3RecipeId, width: number, height: number, steps?: number): string | null {
  if (tier === wantedTier) return null
  if (tier === 'turbo8-544p') {
    // Landing on turbo8-544p is the intended canvas pairing, not a fallback;
    // the step count names what will actually run.
    return `当前画布 ${width}×${height}：Turbo 8 已配对到 544p 变体（turbo8-544p，8 步）。`
  }
  // Any other re-aim means the canvas is not one turbo8 was trained on, so the
  // render falls back to the standard recipe: no turbo8 LoRA, and the steps the
  // picker shows. The step count is named because the fallback is where the
  // number the user picked and the number that runs used to differ.
  return `当前画布 ${width}×${height} 不提供 turbo8（只支持 ${MMH3_TURBO8_CANVASES}），已回退到标准配方（没有 turbo8 的 8 步 LoRA，${stepsPhrase(steps)}）。`
}

/**
 * The warning shown the moment a turbo tier is picked on a canvas it was not
 * trained on — before the submit, so the fallback is never a surprise. The
 * standard recipe runs the steps the picker shows, but without turbo8's LoRA:
 * that is the part the user has to know before the render, because the 8-step
 * weights are what made 8 steps enough in the first place. The experimental
 * turbo8-any tier is the deliberate off-canvas choice and warns differently:
 * not that it will not run, but what it costs when it does.
 */
export function mmh3CanvasTierWarning(tier: Mmh3RecipeId, width: number, height: number, steps?: number): string | null {
  if (tier === 'turbo8-any') {
    return `Turbo 8 · 任意画幅（实验）：在 ${width}×${height} 上用 544p 混合画幅 LoRA 跑 8 步 + sol 稀疏注意力。实测比标准配方快约 4 倍，但运动稳定性低于标准配方（帧间抖动约为其 1.5 倍），适合预览草稿，不适合成片。`
  }
  if (tier !== 'turbo8' && tier !== 'turbo8-544p') return null
  const canvas = tier === 'turbo8' ? { width: 1344, height: 768 } : { width: 960, height: 544 }
  if (width === canvas.width && height === canvas.height) return null
  return `${MMH3_RECIPE_LABELS[tier]} 只在 ${canvas.width}×${canvas.height} 画布上提供；当前画布 ${width}×${height} 会回退到标准配方（没有 turbo8 的 8 步 LoRA，${stepsPhrase(steps)}）。改画幅可用 turbo8，或在「DavAi 配方」里另选一档。`
}

/** How the step count reads in the wording: the number the picker shows. */
function stepsPhrase(steps?: number): string {
  const count = Math.round(Number(steps))
  return Number.isFinite(count) && count > 0 ? `按你选的 ${count} 步运行` : '按你选的步数运行'
}

/**
 * The note for a persisted picture-model name that neither the engine's own
 * /v1/models list nor the standing local mirror matched. The two cases say
 * different things: an engine that answered with a list this name is not in
 * is the engine declining to know it, while a name only the offline mirror
 * was asked about is the mirror's blind spot. Both keep the actionable part —
 * the engine refuses a model name it does not know.
 */
export function mmh3UnknownImageModelNotice(name: string, engineAnswered: boolean): string {
  return engineAnswered
    ? `引擎的模型清单里没有 ${name}，引擎会拒绝未知模型名，请重新选择。`
    : '本地镜像不认识这个名称，且引擎未应答无法核对；引擎会拒绝未知模型名。'
}
