# Renderer performance baseline and trigger conditions

2026-12-04 调研结论。目的：把渲染层的架构债与实测基线记录下来，并给出**明确的触发条件**——在出现可复现的用户可感知卡顿之前，不提前重构。

## 结论

当前库规模下，用户无可感知卡顿，因此不启动渲染层状态重构。架构债真实存在，但未跨过可感知阈值。本文件记录证据与既定的最小修复集，等触发条件满足时直接取用，不必重新调研。

## 实测基线（本机，NVMe 暖缓存）

| 指标 | 实测值 | 说明 |
| --- | --- | --- |
| 冷启动到渲染页就绪 | 0.73 s | CDP page target 出现的时间；瓶颈是 Chromium 资源加载 |
| 空闲全进程 RSS | ≈ 600 MB | 大头是 Chromium 渲染 + GPU 进程，不是 JS 堆 |
| 安装包 | ≈ 100 MB / 平台 | `release/` 实测（mac x64/arm64 zip） |
| 预览帧率上限 | ≈ 3.3 fps | `src/lib/useLivePreview.ts:157,182` 的 300 ms 节流 |
| 生图 / 生视频耗时 | ~16 s / 分钟级 | 引擎 GPU 侧，与应用层语言无关 |

## 架构债证据（file:line）

### 渲染层

- `src/App.tsx` 4,344 行，单一组件，**133 个 `useState`、0 个 `useMemo` 之外的 memo 化、0 个 Context、0 个 `React.memo`**（components/ 同样没有）。
- 每次按键：`prompt = sceneState.scene`（`src/App.tsx:376-379`）→ App 顶层重渲染 → 整棵当前视图 reconciliation。
- 每次按键同步持久化：`minimax.workspace` 持久化 effect 依赖 43 项含 `prompt`（`src/App.tsx:1064-1075`），`writeLocalJson` 是同步 `JSON.stringify + setItem`（`src/lib/localPersistence.ts:1-8`），**无防抖**。
- 每次按键全量签名：`h3ProSourceSignature` 对整个 `sceneState` 做 `JSON.stringify`（`src/App.tsx:710-715`）；`references[].file.preview` 在内存中可能是 MB 级 base64，只在持久化时剥离。
- 每次渲染跑编译链：`allocateWorkspaceReferences → resolveRenderReferenceBindings → bindSceneReferences → compileScene`（`src/App.tsx:4248-4251`），未 memo；`allocateWorkspaceReferences` 还每次读两次 localStorage（`src/lib/promptComposer.ts:146-147`），App 未订阅 hair 库事件。
- `SceneComposer.tsx:97` 每次渲染再编译一次。
- 三个 1 Hz 时钟：`src/App.tsx:722`（`runtimeNow`，只喂状态栏两行）、`src/App.tsx:4119`（GenerateBar，已是叶子）、`src/lib/progressStages.ts:161`（`useElapsedTick`）。后者的非叶子消费点：`ContinueWorkspace.tsx:100`、`Music3Workspace.tsx:103`、`CharacterStudio.tsx:460`、`LocationStudio.tsx:59`。
- 另有 1 Hz 整树刷新：history/queue 轮询 `setJobs`（`src/App.tsx:1120`），任务运行期间持续。
- 媒体网格无虚拟化：`LibraryView.tsx:79` 全量 `map`；兜底缩略图每张卡开一个 `<video>` decoder（`MovieMediaThumbnail.tsx:30-44`）。
- 内存中的 `jobs` 会话内无上界（`slice(0,100)` 只在持久化链路）。

### 主进程（供参考，本期不动）

- 媒体走 `createReadStream` 流式 Range（`electron/main.ts:128-170`），零拷贝级 I/O。
- 像素工作全部 spawn 给 ffmpeg（`main.ts:851-902`）。
- 真正的 CPU 尖峰只有 5 处且偶发：LAN 大上传 base64+JSON（`main.ts:772,688-698`）、移动端 SSE 预览帧 base64（`main.ts:676-681`）、视觉 LLM 图片 base64（`main.ts:1693-1727`）、`object_info` 解析、`settings.json` 每请求重读盘（`main.ts:1240,1277,739`）。

## 触发条件

出现下列**任一**可复现症状时，启动修复：

1. 媒体库 / 结果列表滚动掉帧（长任务 > 16 ms）。
2. 提示词输入有明显延迟（长 prompt 或大 references 时）。
3. 渲染进行中切换工作区卡顿。
4. 库规模 > 300 条且网格出现长任务。

## 最小修复集（触发后先做这三步）

按收益/风险排序，每步独立可回滚 commit，先采基线再改。

### M1 — 提示词链路（3–5 天，最高确定性）

- 输入框本地草稿即时回显 + 300 ms 防抖提交；字数/按钮可用性读草稿（`CreatePromptPanel.tsx:69,113`）。
- `minimax.workspace` 改 800 ms 尾随防抖 + `pagehide` / `visibilitychange` / 卸载三处强制 flush（照抄 `src/App.tsx:945-978` 的 jobs 持久化模式）。
- 编译链拆分 memo：`allocate` 依赖 props 五元组 + accessory/hair 版本号（**需新增订阅 hair 库事件**）；resolve/bind/compile 依次 memo，memo 放在产出 `boundScene/compilation` 的那一层。
- `h3ProSourceSignature` 改为编译输入派生、排除 `file.preview`，加 `v2:` 前缀；旧格式按 legacy 放行一次并重写，保证存量 job 续接。

### M2 — 时钟叶子化（1 天）

- 状态栏两行（`App.tsx:3839-3840`）抽成自带 tick 的小组件，删除顶层 `runtimeNow` 时钟。
- GenerateBar 已是叶子，不动。
- 4 个非叶子 `useElapsedTick` 消费点按工作区单独抽叶子。

### M3 — 网格渲染（1–2 天）

- 先稳定数据流（传入卡片的数组/回调用 `useMemo`/`useCallback`/模块级），再加 `React.memo`。
- `content-visibility: auto` + `contain-intrinsic-size` 用于 LibraryView 网格、JobsView、MovieEditor 素材池；结果条 12 条不加。
- 虚拟化库（`@tanstack/react-virtual` 等）暂不引入；量测仍卡再上。

### 推迟项（各自立 change）

- jobs 双 Context（pending / completed 物理分开）+ 隐藏工作区 memo。收益窗口仅在“渲染进行中切页”，且需与消费方 memo 化耦合。
- `SceneComposer.tsx:97` 的重复编译可随 M1 顺带。
- App.tsx 模块拆分（`docs/optimization-roadmap.md` Phase 2）保持独立立项。

## 验收方法（M1–M3 共用）

- dev-only 渲染计数探针：关键组件挂 `useEffect` 计数，暴露 `window.__renderCounts`。
- CDP 脚本：输入 N 个字符 → 断言媒体卡/库视图渲染计数 = 0、顶层 commit ≤ 阈值。
- 合成数据集 N=100 / N=300 为主，真实 localStorage 数据为辅目验。
- 每条预算：按键 commit ≤ 5 ms（或基线 1/10 取小者）；滚动无 > 16 ms 长任务；每次按键媒体卡/库视图 commit = 0。
- 真机按 AGENTS.md：最小布局 + 典型桌面尺寸，验证空 / 加载 / 成功 / 失败 / 禁用态。

## 调研中发现的无关缺陷（与性能无关，单独排期）

2026-12-04 已在 `fix/renderer-audit-cleanup` 全部处理：

1. ✅ `src/components/MovieEditor.tsx:103`：过滤谓词 `(A && B) || C` 优先级错误——名称命中搜索词时媒体类型筛选被绕过。已修复（`9509bb6`）：谓词抽到 `src/lib/movieMediaFilter.ts`，媒体类型条件始终生效，搜索词同时匹配原始名与中文显示名。
2. ✅ `electron/main.ts:1279`：`candidate.startsWith(`${configured}\\`)` 写死 Windows 分隔符，非 Windows 平台该判断恒为 false，`minimax-media://local` 分支不可用。已修复（`1a0aeb6`）：三处路径包含判断统一复用 `electron/pathContainment.ts` 的 `isPathInsideRoot`，local 分支另加绝对路径与空输出目录守卫。
3. ✅ `src/App.tsx` 未订阅 hair 库事件（`HAIR_LIBRARY_EVENT`），而 `allocateWorkspaceReferences` 每次读 hair 库——补齐订阅是 M1 的前置。已修复（`89eb7a8`）：新增 `hairLibraryVersion` 信号；手机角色同步补 hair/accessory 依赖并做 400 ms 尾随防抖，版本号可直接作为 M1 memo 依赖。
4. ✅ `src/components/SceneContextPanels.tsx` 中 `SceneContextPanels` 组件无人使用（同文件的 `SceneSelectionInspector` 在用），可清理但不要删整个文件。已清理（`696516c`）：删除组件、仅它使用的导入与样式，保留 `SceneSelectionInspector` 及共享的 `.scene-context-card` 规则。
