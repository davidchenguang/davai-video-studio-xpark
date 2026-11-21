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

import type { Mmh3RecipeId } from './mmh3Recipe'

/**
 * The pairing notice for one submit, or null when the chosen tier reached the
 * request unchanged. `wantedTier` is what the user picked, `tier` what
 * `mmh3TierForCanvas` resolved for the submitted canvas.
 */
export function mmh3TierNotice(wantedTier: Mmh3RecipeId, tier: Mmh3RecipeId, width: number, height: number): string | null {
  if (tier === wantedTier) return null
  if (tier === 'turbo8-544p') {
    // Landing on turbo8-544p is the intended canvas pairing, not a fallback;
    // the step count names what will actually run.
    return `当前画布 ${width}×${height}：Turbo 8 已配对到 544p 变体（turbo8-544p，8 步）。`
  }
  // Any other re-aim means the canvas is not one turbo8 was trained on, so the
  // render falls back to the standard recipe at the engine's default steps.
  return `当前画布 ${width}×${height} 不提供 turbo8（只支持 1344×768 与 960×544），已回退到标准配方（引擎默认步数）。`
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
