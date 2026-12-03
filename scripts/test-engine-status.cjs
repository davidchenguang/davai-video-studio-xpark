// The engine-status gates.
//
// The status row tells the user what the engine is doing right now. Two
// classes of lie are pinned here: (1) an idle instance whose weights were
// unloaded (--idle-unload leaves weights empty or dit-less) reading as
// "busy" — busy is what generating/cancelling say, weights only say what is
// resident; (2) a quiet 15-second re-ask announcing itself to screen readers
// or disabling the selector. The tier-pairing notice lives in a pure
// function here too, so its wording cannot drift back into the component.

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { load } = require('./test-ts-loader.cjs')

const root = path.resolve(__dirname, '..')
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
const loadModule = (file) => load(path.join(root, file))

const { mmh3EngineHealth, engineHealthAnnouncement, engineHealthStamp, ENGINE_HEALTH_REFRESH_MS, ENGINE_HEALTH_TTL_MS } = loadModule('src/lib/engine/engineHealth.ts')
const { mmh3TierNotice, mmh3CanvasTierWarning, mmh3UnknownImageModelNotice } = loadModule('src/lib/engine/mmh3Notice.ts')
const { mmh3TierForCanvas } = loadModule('src/lib/engine/mmh3Recipe.ts')

const engine = { id: 'mmh3', kind: 'mmh3', label: 'DavAi (本机)', baseUrl: 'http://127.0.0.1:8888' }

const status = (over = {}) => ({
  reachable: true,
  generating: null,
  cancelling: null,
  queued: 0,
  models: null,
  weights: null,
  memory: null,
  error: null,
  ...over,
})

const ditWeights = [{
  kind: 'dit',
  file: 'minimax_h3_fl2va_pruned_int8_convrot.safetensors',
  bytes: 20979314802,
  digest: '0685701d57698a1b',
  adapters: [{ file: 'minimax_h3_fasth3_vsa_datafree_patch_rank64.safetensors', bytes: 1, digest: '1111222233334444', strength: 1, mode: 'adapter' }],
}]

function gate(name, fn) {
  try {
    fn()
    console.log(`PASS ${name}`)
  } catch (error) {
    console.error(`FAIL ${name}`)
    throw error
  }
}

// S1: an idle instance that unloaded its weights is ready, never busy.
gate('S1 idle + unloaded weights stays ready', () => {
  const health = mmh3EngineHealth(engine, status({ weights: [] }))
  assert.equal(health.state, 'ready')
  assert.ok(health.detail.includes('未驻留权重'), `detail explains the unloaded weights: ${health.detail}`)
  assert.ok(!health.detail.includes('正在生成'), 'an idle engine is not "generating"')
  assert.ok(!health.detail.includes('正忙'), 'an idle engine is not "busy"')
})

// S1b: dit-less weights (some resident, the dit borrowed or gone) do not
// flip an idle instance to busy either.
gate('S1b idle + dit-less weights stays ready', () => {
  const health = mmh3EngineHealth(engine, status({ weights: [{ kind: 'text_encoder', file: 'qwen3vl.safetensors', bytes: 1, digest: 'a', adapters: [] }] }))
  assert.equal(health.state, 'ready')
  assert.ok(!health.detail.includes('正在生成'))
})

// S2: a run in flight is busy, with the queue count.
gate('S2 generating is busy', () => {
  const health = mmh3EngineHealth(engine, status({ generating: '6afe0001', queued: 1 }))
  assert.equal(health.state, 'busy')
  assert.ok(health.detail.includes('正在生成'))
  assert.ok(health.detail.includes('队列 1 个'))
})

// S3: an accepted interrupt is busy with the stop note (generating is null
// in the sub-second window after the interrupt is accepted).
gate('S3 cancelling is busy with the stop note', () => {
  const health = mmh3EngineHealth(engine, status({ cancelling: '6afe0002' }))
  assert.equal(health.state, 'busy')
  assert.ok(health.detail.includes('已受理停止'))
  assert.ok(health.detail.includes('跑完当前步即停'))
})

// S1c: resident weights render the weight line with the fingerprint note.
gate('S1c resident weights render with the fingerprint caveat', () => {
  const health = mmh3EngineHealth(engine, status({ weights: ditWeights }))
  assert.equal(health.state, 'ready')
  assert.ok(health.detail.includes('实际权重'))
  assert.ok(health.detail.includes('指纹 0685701d57698a1b'))
  assert.ok(health.detail.includes('实例口径指纹，非完整性校验'))
})

// S1d: the fast instance follows the same wording — resident, unloaded, or
// busy — and never decides the main instance's busy state.
gate('S1d fast instance note follows the same rules', () => {
  const resident = mmh3EngineHealth(engine, status({ weights: ditWeights }), Date.now(), status({ weights: ditWeights }))
  assert.ok(resident.detail.includes('极速实例') && resident.detail.includes('实际权重'), resident.detail)

  const unloaded = mmh3EngineHealth(engine, status({ weights: ditWeights }), Date.now(), status({ weights: [] }))
  assert.ok(unloaded.detail.includes('极速实例当前未驻留权重'), unloaded.detail)

  const fastBusy = mmh3EngineHealth(engine, status({ weights: ditWeights }), Date.now(), status({ generating: '6afe0003', weights: [] }))
  assert.equal(fastBusy.state, 'ready', 'a busy fast instance does not make the main instance busy')
  assert.ok(fastBusy.detail.includes('极速实例正在生成'), fastBusy.detail)

  const offline = mmh3EngineHealth(engine, status({ weights: ditWeights }), Date.now(), status({ reachable: false, error: 'connect ECONNREFUSED' }))
  assert.ok(!offline.detail.includes('极速实例'), 'an unreachable fast instance is not narrated')
})

// S4: the announcement carries the badge and detail; the timestamp stays
// out of it so an unchanged state is never re-announced by a quiet refresh.
gate('S4 the timestamp stays out of the announcement', () => {
  const health = mmh3EngineHealth(engine, status({ weights: [] }))
  const announcement = engineHealthAnnouncement(health)
  const stamp = engineHealthStamp(health)
  assert.ok(stamp.includes('检查于'), stamp)
  assert.ok(!announcement.includes('检查于'), announcement)
  assert.ok(announcement.includes('● 就绪'), announcement)
  assert.equal(engineHealthStamp(undefined), '')
  assert.equal(engineHealthAnnouncement(undefined), '尚未检查。')
})

// S5: the quiet refresh is silent and bounded.
gate('S5 the refresh cadence is silent and bounded', () => {
  assert.equal(ENGINE_HEALTH_REFRESH_MS, 15_000, 'the spec pins the 15-second cadence')
  assert.ok(ENGINE_HEALTH_TTL_MS >= ENGINE_HEALTH_REFRESH_MS, 'freshness outlives one refresh tick')

  const hook = read('src/lib/engine/useEngineSelection.ts')
  assert.ok(hook.includes('if (!document.hidden) void runChecks({ silent: true })'), 'the timer only ticks while the page is visible')
  assert.ok(hook.includes('visibilitychange'), 'returning to the foreground catches up immediately')
  assert.ok(hook.includes('if (!options.silent) setChecking(true)'), 'a silent pass never raises the checking flag')

  const selector = read('src/components/EngineSelector.tsx')
  assert.ok(/<span aria-hidden="true">\{engineHealthStamp\(current\)\}<\/span>/.test(selector), 'the stamp is rendered aria-hidden')
  assert.ok(selector.includes('{engineHealthAnnouncement(current)}'), 'the live region carries only the announcement')
})

// S6: the tier-pairing notice says what actually happens.
gate('S6 the tier-pairing notice describes the real pairing', () => {
  // The canvas-paired case: 960×544 re-aims turbo8 to turbo8-544p.
  assert.equal(mmh3TierForCanvas('turbo8', 960, 544), 'turbo8-544p')
  const paired = mmh3TierNotice('turbo8', 'turbo8-544p', 960, 544)
  assert.ok(paired.includes('turbo8-544p') && paired.includes('8 步'), paired)
  assert.ok(!paired.includes('回退') && !paired.includes('30 步'), paired)

  // The fallback case: an untrained canvas falls back to the standard recipe.
  assert.equal(mmh3TierForCanvas('turbo8', 1344, 576), 'off')
  const fallback = mmh3TierNotice('turbo8', 'off', 1344, 576, 8)
  assert.ok(fallback.includes('标准配方'), fallback)
  assert.ok(fallback.includes('没有 turbo8 的 8 步 LoRA'), fallback)
  assert.ok(fallback.includes('按你选的 8 步运行'), `the notice names the steps that will run: ${fallback}`)
  assert.ok(!fallback.includes('30 步'), fallback)

  // No re-aim, no notice.
  assert.equal(mmh3TierNotice('turbo8', mmh3TierForCanvas('turbo8', 1344, 768), 1344, 768), null)
  assert.equal(mmh3TierNotice('off', 'off', 1344, 768), null)
  // The experimental tier never re-aims, so a submit of it stays silent — the
  // picker warning already said what it costs.
  assert.equal(mmh3TierNotice('turbo8-any', mmh3TierForCanvas('turbo8-any', 1056, 608), 1056, 608), null)

  // The component delegates instead of wording it inline.
  const app = read('src/App.tsx')
  assert.ok(app.includes('mmh3TierNotice(wantedTier, tier, options.width, options.height, options.steps)'), 'App.tsx uses the pure notice function')
  assert.ok(!/已回退到标准 \d+ 步/.test(app), 'no hardcoded step count remains in the component')
})

// S6b: the picker warns before the submit, not only after it. A turbo tier on
// a canvas it was not trained on runs the standard recipe — the chosen steps,
// but without the turbo8 LoRA, which is the part worth knowing before the
// render, so the warning has to say both.
gate('S6b the canvas warning names the fallback and its step count', () => {
  const warning = mmh3CanvasTierWarning('turbo8', 1056, 608, 8)
  assert.ok(warning, 'a turbo tier on an untrained canvas warns')
  assert.ok(warning.includes('1056×608'), warning)
  assert.ok(warning.includes('1344×768'), warning)
  assert.ok(warning.includes('没有 turbo8 的 8 步 LoRA'), `the warning says the LoRA is not applied: ${warning}`)
  assert.ok(warning.includes('按你选的 8 步运行'), `the warning names the steps that will actually run: ${warning}`)

  // The canvas the tier runs on says nothing.
  assert.equal(mmh3CanvasTierWarning('turbo8', 1344, 768, 8), null)
  assert.equal(mmh3CanvasTierWarning('turbo8-544p', 960, 544, 8), null)
  // A tier without a canvas of its own says nothing.
  assert.equal(mmh3CanvasTierWarning('off', 1056, 608, 8), null)
  assert.equal(mmh3CanvasTierWarning('pdmd', 1056, 608, 8), null)

  // The experimental tier warns differently: not that it will not run, but
  // what it costs when it does — the measured speed and the measured wobble.
  const experiment = mmh3CanvasTierWarning('turbo8-any', 1056, 608, 8)
  assert.ok(experiment, 'the experimental tier warns on every canvas')
  assert.ok(experiment.includes('544p'), experiment)
  assert.ok(experiment.includes('8 步'), experiment)
  assert.ok(experiment.includes('4 倍'), `the warning names the measured speedup: ${experiment}`)
  assert.ok(experiment.includes('运动稳定'), `the warning names the measured cost: ${experiment}`)
  assert.ok(experiment.includes('预览草稿'), `the warning says what the tier is for: ${experiment}`)
  assert.ok(!experiment.includes('回退'), 'the experimental choice is not called a fallback')

  // The picker shows it: the warning rides on the preset that resolves to a
  // different tier on this canvas.
  const app = read('src/App.tsx')
  assert.ok(app.includes('mmh3CanvasTierWarning('), 'the inspector asks the pure warning function')
  assert.ok(app.includes('presetTierRuns'), 'the inspector resolves the preset tier for the current canvas')
})

// S7: the picture models the engine offers ride on the health, each with
// whether this machine holds its checkpoints — /v1/models populates the picker
// and the per-model readiness, an offline engine never guesses, and the
// wording of the status line itself is untouched by the models.
gate('S7 per-model readiness rides on the engine health', () => {
  const models = [
    {
      name: 'h3-image', kind: 't2i', steps: 6, width: 2048, height: 2048, edit: true,
      resolutions: { min_area: 4194304, max_area: 16777216, multiple: 32 },
      files: { dit: 'image/minimax_h3_image_int8.safetensors', text_encoder: 'text_encoders/qwen_3_4b.safetensors', vae: 'vae/ae_image.safetensors' },
      filesPresent: { dit: true, text_encoder: true, vae: true },
    },
    {
      name: 'z-image-turbo', kind: 't2i', steps: 8, width: 1024, height: 1024, edit: false,
      resolutions: { min_area: 262144, max_area: 4194304, multiple: 16 },
      files: { dit: 'diffusion_models/z_image_turbo_int8_convrot.safetensors', text_encoder: 'text_encoders/qwen_3_4b.safetensors', vae: 'vae/ae.safetensors' },
      filesPresent: { dit: false, text_encoder: true, vae: true },
    },
    // The registry is multi-kind: the engine also lists its music models
    // (ace-step-turbo, minimax-music3) beside the picture ones, with no
    // width/height of their own. The health's imageModels are the picture
    // models only — a t2music entry must never reach the picture picker.
    {
      name: 'ace-step-turbo', kind: 't2music', steps: 8, width: 0, height: 0, edit: false,
      resolutions: { min_area: 0, max_area: 0, multiple: 0 },
      files: { dit: 'diffusion_models/acestep_v1.5_xl_turbo_bf16.safetensors', text_encoder: 'text_encoders/qwen_0.6b_ace15.safetensors', vae: 'vae/ace_1.5_vae.safetensors' },
      filesPresent: { dit: true, text_encoder: true, vae: true },
    },
  ]
  const health = mmh3EngineHealth(engine, status(), Date.now(), null, models)
  // The loader realm hands back objects with a different prototype, so the
  // strict comparison reads them through JSON, the same as the routing suite.
  assert.deepEqual(
    JSON.parse(JSON.stringify(health.imageModels.map((model) => [model.name, model.available, model.missing]))),
    [
      ['h3-image', true, []],
      ['z-image-turbo', false, ['diffusion_models/z_image_turbo_int8_convrot.safetensors']],
    ],
    'each model is ready or names the checkpoints it lacks',
  )
  assert.equal(health.state, 'ready', 'a missing picture checkpoint does not break the engine status')

  // The bounds ride with each model, so the picker can warn without asking again.
  assert.deepEqual(
    JSON.parse(JSON.stringify(health.imageModels[1].resolutions)),
    { min_area: 262144, max_area: 4194304, multiple: 16 },
    "Z-Image-Turbo's canvas bounds ride on the health",
  )

  // A server without a models directory says nothing about presence, and the
  // health must not turn that silence into a guess.
  const unvouched = mmh3EngineHealth(engine, status(), Date.now(), null, models.map((model) => ({ ...model, filesPresent: null })))
  assert.equal(unvouched.imageModels[1].available, null, 'an unvouched model stays unknown')
  assert.equal(unvouched.imageModels[1].missing.length, 0, 'an unvouched model names no missing file')

  // An engine that did not answer /v1/models keeps the picker on the local
  // mirror: the health carries no models of its own.
  assert.equal(mmh3EngineHealth(engine, status(), Date.now(), null, null).imageModels, undefined, 'no models answer, no models on the health')
  assert.equal(mmh3EngineHealth(engine, status(), Date.now(), null, []).imageModels, undefined, 'an empty models answer reads as no answer')

  // An offline engine is offline; it never lists models it cannot vouch for.
  const offline = mmh3EngineHealth(engine, status({ reachable: false, error: 'connect ECONNREFUSED' }), Date.now(), null, models)
  assert.equal(offline.state, 'offline')
  assert.equal(offline.imageModels, undefined, 'an offline engine carries no models')
})

// S8: a persisted picture-model name nobody knows is attributed to the one
// that does not know it — the engine that answered with a list this name is
// not in, or the offline mirror standing in for an engine that said nothing.
// Both keep the actionable part; the component delegates the wording.
gate('S8 the unknown picture-model note says who does not know it', () => {
  const fromEngine = mmh3UnknownImageModelNotice('old-name', true)
  assert.ok(fromEngine.includes('引擎的模型清单里没有 old-name'), fromEngine)
  assert.ok(fromEngine.includes('引擎会拒绝未知模型名'), fromEngine)
  assert.ok(!fromEngine.includes('本地镜像'), 'an engine that answered is not the mirror')

  const fromMirror = mmh3UnknownImageModelNotice('old-name', false)
  assert.ok(fromMirror.includes('本地镜像不认识这个名称'), fromMirror)
  assert.ok(fromMirror.includes('引擎未应答'), fromMirror)
  assert.ok(fromMirror.includes('引擎会拒绝未知模型名'), fromMirror)
  assert.ok(!fromMirror.includes('清单'), 'a silent engine has no list to be missing from')

  // The component delegates instead of wording it inline, the same as the
  // tier notice in S6.
  const image = read('src/components/H3ImageWorkspace.tsx')
  assert.ok(image.includes('mmh3UnknownImageModelNotice('), 'the image workspace uses the pure notice function')
  assert.ok(!image.includes('引擎的模型清单里没有'), 'the wording is not said inline')
})

// S9: the picture picker groups the registry by recommendation. The engine
// default and the h3-image family form the official group; the rest of the
// t2i registry sits in a second group — the recommendation is visible at
// choice time, not only in the page description. The catalog descriptions
// carry the split's other half: what Z-Image alone offers (the 40-step
// original with CFG) and where the quick path lives.
gate('S9 the picture picker groups the registry by recommendation', () => {
  const image = read('src/components/H3ImageWorkspace.tsx')
  assert.ok(image.includes('<optgroup label="H3-Image · 官方推荐">'), 'the official H3-Image group heads the picker')
  assert.ok(image.includes('<optgroup label="其他图像模型">'), 'the other image models sit in their own group')
  // The split reads the registry name — isH3ImageModel matches ComfyUI file
  // names (minimax_h3_image_*), which the registry does not use.
  assert.ok(image.includes("name.startsWith('h3-image')"), 'the group split reads the registry name')
  const { workspaceCatalog } = loadModule('src/lib/workspaceCatalog.ts')
  const h3image = workspaceCatalog.find((item) => item.id === 'h3image')
  const zimage = workspaceCatalog.find((item) => item.id === 'zimage')
  assert.ok(h3image.description.includes('推荐'), 'the H3 entry keeps its recommendation in the description')
  assert.ok(zimage.description.includes('40 步'), 'the Z-Image entry names what it alone offers')
  assert.ok(zimage.description.includes('H3 图片'), 'the Z-Image entry names the quick path')
})

// S10: the settings page reuses the same engine health the workspaces see —
// one mount-wide check, a silent refresh, and a per-row badge next to the
// address it describes. The default-engine warning is the only place the
// health and the default choice meet: it says the consequence (new
// workspaces start broken) without disabling the option, because an engine
// that is down now may be back before the next render.
gate('S10 the settings engines section surfaces per-engine health', () => {
  const settings = read('src/components/SettingsView.tsx')
  // The section mounts the same selection hook the workspaces use, with its
  // own storage key so it never writes over a workspace's remembered choice.
  assert.ok(settings.includes("useEngineSelection('davai_settings_engines'"), 'the settings page mounts its own engine-selection health')
  // One button asks every H3 engine at once.
  assert.ok(settings.includes('测试 DavAi 引擎'), 'the section header carries the test-all button')
  assert.ok(settings.includes('测试连接'), 'the ComfyUI section keeps its own connection test')
  // Each mmh3 row shows its own badge and one-line detail under the fields.
  assert.ok(settings.includes('engineRowBadge('), 'rows render their badge through the shared helper')
  assert.ok(settings.includes('role="status"'), 'the detail line is a live region')
  // The default-engine warning exists as a pure helper: it speaks only for
  // offline / models-missing and never names a healthy engine.
  const { defaultEngineHealthWarning, engineRowBadge, enginesOverallState, ENGINES_OVERALL_LABELS } = loadModule('src/components/settingsEngineHealth.ts')
  assert.equal(defaultEngineHealthWarning(undefined), '', 'no health yet means no warning')
  assert.equal(defaultEngineHealthWarning({ engineId: 'mmh3', kind: 'mmh3', state: 'ready', detail: '', missing: [], checkedAt: 0 }), '', 'a ready default is not warned about')
  assert.equal(defaultEngineHealthWarning({ engineId: 'mmh3', kind: 'mmh3', state: 'busy', detail: '', missing: [], checkedAt: 0 }), '', 'a busy default is not warned about')
  assert.ok(defaultEngineHealthWarning({ engineId: 'mmh3', kind: 'mmh3', state: 'offline', detail: '', missing: [], checkedAt: 0 }).includes('离线'), 'an offline default warns')
  assert.ok(defaultEngineHealthWarning({ engineId: 'mmh3', kind: 'mmh3', state: 'models-missing', detail: '', missing: ['x.safetensors'], checkedAt: 0 }).includes('缺少模型文件'), 'a models-missing default warns')

  // A row shows its own state: the badge carries the class, the detail line
  // carries the sentence, and an engine nobody asked yet says so.
  const unchecked = engineRowBadge(undefined)
  assert.equal(unchecked.className, 'engine-health engine-health-unknown', 'an unchecked engine is grey, not green')
  assert.equal(unchecked.label, '尚未检查', 'an unchecked engine says it was not checked')
  const offline = engineRowBadge({ engineId: 'mmh3', kind: 'mmh3', state: 'offline', detail: '连接被拒绝。请检查 mmh3.service 与 mmh3-fast.service 是否在运行。', missing: [], checkedAt: 0 })
  assert.equal(offline.className, 'engine-health engine-health-offline', 'the badge class names the state')
  assert.ok(offline.detail.includes('连接被拒绝'), 'the detail line says what is wrong')
  assert.ok(!offline.detail.includes('离线'), 'the detail line does not repeat the badge word')
  const ready = engineRowBadge({ engineId: 'mmh3', kind: 'mmh3', state: 'ready', detail: 'DavAi 服务可达。', missing: [], checkedAt: 0 })
  assert.equal(ready.className, 'engine-health engine-health-ready', 'a ready engine reads as ready')

  // The section pill takes the worst news any engine has; an engine that has
  // not answered yet is not a failure and does not demote it.
  assert.equal(enginesOverallState([]), 'unchecked', 'no engines means unchecked')
  assert.equal(enginesOverallState([undefined, undefined]), 'unchecked', 'unanswered engines are not failures')
  assert.equal(enginesOverallState(['ready', 'ready']), 'ready', 'all ready means ready')
  assert.equal(enginesOverallState(['ready', 'busy']), 'busy', 'a busy engine shows as busy')
  assert.equal(enginesOverallState(['ready', 'models-missing']), 'models-missing', 'a missing model shows as such')
  assert.equal(enginesOverallState(['ready', 'offline']), 'offline', 'an offline engine wins the section')
  assert.equal(enginesOverallState(['offline', 'models-missing']), 'offline', 'offline outranks the rest')
  assert.equal(ENGINES_OVERALL_LABELS.ready, '就绪', 'the ready section reads as ready')
  assert.ok(ENGINES_OVERALL_LABELS.offline.includes('离线'), 'the offline section names the offline engine')
})

// S11: the two settings sections each own one thing. ComfyUI is a single
// global connection configured in one place; the H3 section lists only the
// mmh3 instances. Nothing is editable twice, nothing is tested twice, and
// the summary line says the state once instead of twice.
gate('S11 the settings engine sections have one job each', () => {
  const settings = read('src/components/SettingsView.tsx')
  const comfySection = settings.slice(settings.indexOf('id="settings-engine"'), settings.indexOf('id="settings-engines"'))
  const h3Section = settings.slice(settings.indexOf('id="settings-engines"'), settings.indexOf('id="settings-default-engine"'))
  const defaultSection = settings.slice(settings.indexOf('id="settings-default-engine"'), settings.indexOf('id="settings-routing"'))

  // The ComfyUI connection owns its own address AND its own token: the token
  // field used to live only in the H3 list, so one engine's settings were
  // split across two sections.
  assert.ok(comfySection.includes('id="comfy-url"'), 'the ComfyUI section keeps the address')
  assert.ok(comfySection.includes('id="comfy-token"'), 'the ComfyUI section owns the token too')
  assert.ok(!h3Section.includes('id="comfy-token"'), 'the H3 section does not re-edit the ComfyUI token')
  assert.ok(!h3Section.includes('id="comfy-url"'), 'the H3 section does not re-edit the ComfyUI address')

  // The H3 section lists mmh3 instances only — ComfyUI is not a peer choice
  // inside it, so the two sections stop saying contradictory things.
  assert.ok(h3Section.includes('id="settings-engines"'), 'the H3 section is the second one')
  assert.ok(h3Section.includes('h3EngineEntries.map('), 'the H3 rows are the mmh3 rows')
  assert.ok(!h3Section.includes('engine.id === \'comfy\''), 'the H3 section never treats ComfyUI as one of its rows')
  // The mmh3 rows show the address and the token as two fields, the way the
  // ComfyUI section does, instead of one field carrying both.
  assert.ok(h3Section.includes('value={engineAddressOf(engine.baseUrl)}'), 'the mmh3 address field shows the address alone')
  assert.ok(h3Section.includes('value={engineTokenOf(engine.baseUrl)}'), 'the mmh3 token field shows the token alone')

  // The default engine is its own card: it is the one choice that spans both
  // engine families, so it must not sit inside the DavAi-only card.
  assert.ok(defaultSection.includes('id="settings-default-engine"'), 'the default engine has its own section')
  assert.ok(defaultSection.includes('id="active-engine"'), 'the default section owns the select')
  assert.ok(defaultSection.includes('defaultEngineOptions.map('), 'the default select lists both families')
  assert.ok(!h3Section.includes('id="active-engine"'), 'the DavAi card no longer hosts the default select')

  // One button per job: the ComfyUI section tests ComfyUI, the H3 section
  // tests the mmh3 instances. The H3 button no longer re-runs the ComfyUI
  // check the section above already owns.
  assert.ok(comfySection.includes('测试连接'), 'the ComfyUI section keeps its own test button')
  assert.ok(h3Section.includes('测试 DavAi 引擎'), 'the H3 section tests the H3 engines')
  const h3Button = h3Section.slice(h3Section.indexOf('测试 DavAi 引擎'), h3Section.indexOf('测试 DavAi 引擎') + 300)
  assert.ok(!h3Button.includes('onCheck()'), 'the H3 test button no longer re-runs the ComfyUI check')

  // The state is said once. The detail line is the sentence; the badge above
  // it is the label — the line must not open by repeating the label.
  const { mmh3EngineHealth } = loadModule('src/lib/engine/engineHealth.ts')
  const { engineRowBadge } = loadModule('src/components/settingsEngineHealth.ts')
  const engine = { id: 'mmh3', kind: 'mmh3', label: 'DavAi (本机)', baseUrl: 'http://127.0.0.1:8888' }
  const health = mmh3EngineHealth(engine, { reachable: false, generating: null, cancelling: null, queued: 0, models: null, weights: null, memory: null, error: '连接被拒绝' })
  const offline = engineRowBadge(health)
  assert.ok(!offline.detail.includes('离线 ·'), 'the detail line does not repeat the badge label')
  assert.ok(!offline.detail.includes('离线'), 'the detail line does not repeat the badge word')
  assert.ok(offline.detail.startsWith('连接被拒绝'), 'the detail line opens with the reason')
})

// S11b: the engine's own reason must not be doubled into "服务。。" — the
// reason a failed probe reports usually ends in a full stop already. And the
// sentence must not open by saying the state the badge already says.
gate('S11b an engine reason is not doubled into two full stops', () => {
  const { mmh3EngineHealth } = loadModule('src/lib/engine/engineHealth.ts')
  const engine = { id: 'mmh3', kind: 'mmh3', label: 'DavAi (本机)', baseUrl: 'http://127.0.0.1:8888' }
  const withStop = mmh3EngineHealth(engine, { reachable: false, generating: null, cancelling: null, queued: 0, models: null, weights: null, memory: null, error: '浏览器预览无法访问本机 DavAi 服务。' })
  assert.ok(!withStop.detail.includes('。。'), `the detail has one full stop: ${withStop.detail}`)
  assert.ok(withStop.detail.includes('浏览器预览无法访问本机 DavAi 服务。'), 'the original reason survives')
  assert.ok(!withStop.detail.includes('离线'), 'the detail does not repeat the badge word')
  const withoutStop = mmh3EngineHealth(engine, { reachable: false, generating: null, cancelling: null, queued: 0, models: null, weights: null, memory: null, error: '连接被拒绝' })
  assert.ok(!withoutStop.detail.includes('。。'), `the detail has one full stop: ${withoutStop.detail}`)
  assert.ok(withoutStop.detail.includes('连接被拒绝。'), 'a reason without a stop still gets one')
  const silent = mmh3EngineHealth(engine, { reachable: false, generating: null, cancelling: null, queued: 0, models: null, weights: null, memory: null })
  assert.ok(silent.detail.includes('mmh3.service'), 'a failure without a reason still says what to check')
})

// S12: the address and the token are two fields, so the helpers that split
// them have to be exact: the token leaves the address, the address keeps
// every other query parameter, and clearing the token leaves no empty
// parameter behind.
gate('S12 the address and the token are two fields', () => {
  const { engineAddressOf, engineTokenOf, engineUrlWithToken } = loadModule('src/lib/engine/engines.ts')
  assert.equal(engineAddressOf('http://127.0.0.1:8188'), 'http://127.0.0.1:8188', 'a plain address is its own address')
  assert.equal(engineAddressOf('http://127.0.0.1:8188?engineToken=abc'), 'http://127.0.0.1:8188', 'the token is not part of the address')
  assert.equal(engineAddressOf('http://x:8188?foo=1&engineToken=abc'), 'http://x:8188?foo=1', 'the other query parameters stay')
  assert.equal(engineTokenOf('http://127.0.0.1:8188?engineToken=abc'), 'abc', 'the token comes back out')
  assert.equal(engineTokenOf('http://127.0.0.1:8188'), '', 'an address without a token has none')
  assert.equal(engineTokenOf('http://127.0.0.1:8188?engineToken=a%20b'), 'a b', 'an encoded token comes back decoded')
  assert.equal(engineUrlWithToken('http://127.0.0.1:8188', 'abc'), 'http://127.0.0.1:8188?engineToken=abc', 'the token rides in the query')
  assert.equal(engineUrlWithToken('http://x:8188?foo=1', 'abc'), 'http://x:8188?foo=1&engineToken=abc', 'an address with a query keeps it')
  assert.equal(engineUrlWithToken('http://127.0.0.1:8188?engineToken=abc', ''), 'http://127.0.0.1:8188', 'clearing the token leaves no empty parameter')
  assert.equal(engineUrlWithToken('http://127.0.0.1:8188', ''), 'http://127.0.0.1:8188', 'no token means no query')
  // The round trip is what the two fields rely on: what the address field
  // shows is what the URL keeps once the token is put back.
  assert.equal(engineAddressOf(engineUrlWithToken('http://127.0.0.1:8188', 'abc')), 'http://127.0.0.1:8188', 'the address survives the round trip')
  assert.equal(engineTokenOf(engineUrlWithToken('http://127.0.0.1:8188', 'abc')), 'abc', 'the token survives the round trip')
})

// S13: the engine's display name is DavAi everywhere the user reads it, but
// nothing technical moves. The id, the kind, the API names and the systemd
// units stay "mmh3" — they name the service on disk, not the engine on screen —
// and a stored label that is still the old default moves to the new name while
// a label the user typed stays theirs.
gate('S13 the engine is called DavAi on screen and mmh3 under it', () => {
  const settings = read('src/components/SettingsView.tsx')
  assert.ok(settings.includes("['engines', 'DavAi 引擎']"), 'the sidebar names the section DavAi 引擎')
  assert.ok(settings.includes('<strong>DavAi 引擎</strong>'), 'the section heading agrees with the sidebar')
  assert.ok(settings.includes('测试 DavAi 引擎'), 'the test button carries the same name')
  assert.ok(settings.includes("'DavAi (本机)'"), 'the built-in instance is DavAi (本机)')
  // The technical identity is untouched: renaming the display must never
  // reach the id, the kind or the API surface.
  assert.ok(settings.includes("id: 'mmh3', label: 'DavAi (本机)', kind: 'mmh3'"), 'the engine id and kind stay mmh3')
  const app = read('src/App.tsx')
  assert.ok(!app.includes('mmh3 引擎离线'), 'the offline blocker names DavAi')
  assert.ok(app.includes('DavAi 引擎离线：请检查 mmh3.service 与 mmh3-fast.service 是否在运行。'), 'the blocker still points at the real systemd units')

  const { presetEngines, normalizeEngineSettings, MMH3_ENGINE_ID } = loadModule('src/lib/engine/engines.ts')
  const preset = presetEngines('http://127.0.0.1:8188').find((engine) => engine.id === MMH3_ENGINE_ID)
  assert.equal(preset?.label, 'DavAi (本机)', 'a fresh install meets DavAi (本机)')
  // A stored label that is exactly the old default is the default renamed.
  const legacy = normalizeEngineSettings({ comfyUrl: 'http://127.0.0.1:8188', engines: [
    { id: 'comfy', label: 'ComfyUI', kind: 'comfy', baseUrl: 'http://127.0.0.1:8188' },
    { id: 'mmh3', label: 'mmh3 (本机)', kind: 'mmh3', baseUrl: 'http://127.0.0.1:8888' },
  ] })
  const legacyEngine = legacy.engines.find((engine) => engine.id === MMH3_ENGINE_ID)
  assert.equal(legacyEngine?.label, 'DavAi (本机)', 'the old default label moves to the new name')
  assert.equal(legacyEngine?.kind, 'mmh3', 'the kind never moves')
  // A label the user typed is theirs.
  const custom = normalizeEngineSettings({ comfyUrl: 'http://127.0.0.1:8188', engines: [
    { id: 'comfy', label: 'ComfyUI', kind: 'comfy', baseUrl: 'http://127.0.0.1:8188' },
    { id: 'mmh3', label: '工作站引擎', kind: 'mmh3', baseUrl: 'http://127.0.0.1:8888' },
  ] })
  assert.equal(custom.engines.find((engine) => engine.id === MMH3_ENGINE_ID)?.label, '工作站引擎', 'a custom label is kept')
})

console.log('engine status tests passed')
