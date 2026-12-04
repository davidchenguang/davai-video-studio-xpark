# DavAi 设计规范

> 面向 DavAi Video Studio 的界面规范。参考 [Arc Design](https://www.arco.design/) 的**规范方法**（语义化命名、刻度化、单一强调色），但保留本产品自己的深色工作站气质与既有的四套主题。
>
> 状态：Phase 1（导航与命名）已落地；Phase 2（刻度就位）与 Phase 3（试点屏整屏重排）待办。

---

## 0. 为什么要有一份规范

改造前的界面有三个结构性问题，它们都不是"好不好看"的问题：

1. **同一份导航被手写了四遍**：`src/lib/workspaceNavigation.ts`、`src/components/WorkspaceSidebar.tsx`、`src/lib/workspaceTips.ts`、`src/MobileApp.tsx` 各自维护一份工作区清单，名字、顺序、分组各不相同。结果是"堆砌感"——条目之间没有逻辑关系，只是被放在一起。
2. **没有刻度**：全项目 **1453 处 `font-size` 裸值**（分布在 29 个 CSS 文件中的 25 个），字号从 6px 到 30px，其中 **579 处小于 10px**；**891 处 `border-radius` 裸值**散落在 **19 个离散半径**上。唯一被定义过的刻度变量 `--radius` 有 **6 处定义**（7px / 10px / 12px 各若干），其中 `src/original-theme.css` 用 `!important` 把它钉死在 12px，于是全项目事实上是"所有元素一个圆角"——正是第 9.4 节禁止的模板特征；而 891 处裸值里只有 **17 处**用了 `var(--radius)`。z-index 另有 89 处裸值。
3. **规范没有被引用**：产品没有成套的界面规范，所以每一次改版都是一次局部挪动，而不是一次有依据的决定。

这份文档是后面两条改动的依据：**界面的设计**（第 2–8 节）与**模块的规范化**（第 9 节）。

---

## 1. 原则

1. **按产出物组织，不按引擎组织。** 用户要的是"一个视频"，不是"用 LTX 生成的视频"。引擎名是条目的副信息，不是分组依据。
2. **一个名字只写一次。** 每个工作区只有一个正式名称，侧栏、查找器、顶栏、状态栏、项目管理器全部读同一份清单。
3. **一个强调点。** 整套界面只有一处允许"用力"：当前所在的工作区。其余保持安静。
4. **密集，但有节奏。** 这是专业工具，不是营销页。密度靠 4px 原子单位与稳定的行高建立，不靠缩小字号。
5. **可逆。** 分阶段推进，每一阶段独立可验收、可回退；主题与本地化守卫全程保持绿。

---

## 2. 色彩

### 2.1 四层结构

| 层 | 作用 | 变量 |
| --- | --- | --- |
| 基础层 | 主题的原始色板，随主题切换 | `--bg` `--surface` `--surface-1` `--surface-2` `--surface-3` `--line` `--line-strong` `--text` `--muted` `--muted-2` `--accent` `--accent-ink` |
| 语义层 | 组件按角色取值，不直接用基础层 | `--oy-bg` `--oy-panel` `--oy-panel-raised` `--oy-elevated` `--oy-border` `--oy-border-strong` `--oy-hover` `--oy-selected` `--oy-text` `--oy-muted` `--oy-muted-2` `--oy-accent` `--oy-accent-hover` `--oy-focus` |
| 刻度层 | 只描述量级，与主题无关 | `--oy-space-*` `--oy-radius-*` `--oy-font-*` `--oy-control-*` `--oy-shadow-*` `--oy-z-*` `--oy-duration-*` `--oy-ease-standard` |
| 身份层 | 数据层身份与预览面 | `--identity-movie`（剪辑窗时间线）`--playhead`（播放头）`--preview-*`；工作区框架一律走语义层 accent，不设身份色 |

四套主题（墨绿默认 / 蓝色经典 / Comfy 黄 / 亮色）只改基础层与状态层。语义层的 `--oy-*` 色
token 在 `src/styles/tokens.css` 里全部别名到主题词汇（`--oy-panel: var(--surface)` 等，
`studio-refresh.css` 再以 `!important` 钉一遍），因此新增组件不需要为每个主题写一遍，也不会
出现"组件库自带一套配色"。

> `src/styles/tokens.css` 不再持有任何颜色字面量（守卫钉死）：oy 层是别名层，不是第二套配色。

### 2.2 规则

- **一个强调色。** `--accent` 是当前主题的主色，只用于"当前选中""可点击的主操作""焦点环"。不要在一屏里出现第二个同样响亮的颜色。
- **状态色只用于状态。** 成功、警告、危险、成功提示不能拿来当装饰或分类色。
- **深色主题不用纯黑代替近黑。** 层次靠 `--surface` 系列与 `--line` 建立，而不是把背景压到 `#000`。
- **每个颜色字面必须落档（2026-11-30 起无豁免）**。`scripts/arco-palette.json` 收录 Arco 编译
  产物全部档位，`scripts/arco-neutral.json` 收录本产品登记的中性档；`test-theme.cjs` 逐文件
  扫描 CSS 字面量——3/4/6/8 位 hex、`rgb()/rgba()`（逗号与空格两种写法）都必须解析到这两套
  档位之一；声明值里的**命名色关键字**（`white`/`red`/`gray`/…）一律非法。没有任何文件持有
  豁免身份：没有 `theme-exempt` 注释，词汇 token 不允许字面回退（`var(--danger, #…)`、
  `var(--scrim, rgb(…))` 一律非法——回退永远走不通，删掉）。
- **中性梯只有一套，且带 alpha。**（2026-11-30 第二轮裁决：选「归档中性梯 + alpha」，另一条
  出路是登记成"主题色偏纱罩"声明类别）暗主题共用 Arco 暗色 bg/gray 刻度（`#17171a /
  #232324 / #2a2a2b / #2e2e30 / #484849`）与白阶墨水换算（text-1 90%、muted 75%、muted-2
  70%）；亮主题用 Arco 亮色灰阶。**登记的中性档**（`scripts/arco-neutral.json`）：
  `#000000 #ffffff #17171a #232324 #2a2a2b #2e2e30 #484849 #e5e5e6 #c9c9ca #b9b9ba`。
  **alpha 是自由维度**：半透明深底与纱罩一律写成「登记中性档 + alpha」（`rgb(0 0 0 / 78%)`、
  `rgb(23 23 26 / 96%)`），不再允许带色偏的深底。旧守卫的 `isGray(<32)` 通道会放行
  `rgb(12 14 17 / 88%)` 这类值——该通道已删除，81 处色偏深底全部归档到中性档，
  "每个字面都 resolve 到一个档位"这句话现在是字面成立的。
- **配对守 Arco 惯法，小字守 AA。** 暗色软底 = `rgba(color-6, 20%)` 填充 + 近白墨水（`--chip-ink`）；
  亮色软底 = level-1 实档（如 arcoblue-1 `#e8f3ff`）+ 同家族深档墨水（arcoblue-7）。配对在守卫里
  真实合成后校 AA ≥ 4.5:1——"档位上"不等于"读得清"（2026-11-30 用户实测纠正）。Arco 自身
  配对过不了 AA 的小字，取同家族深一档（是档位选择，不是豁免）：如亮主题完成态墨水
  `--success-ink: #006622`。
- **状态配对 token（2026-11-30 LTX 复核）**：警告与成功态各有「软底 + 深墨」一对 token——
  `--warn-soft` / `--warn-ink`、`--ok-soft` / `--ok-ink`。暗主题：软底 = 状态色 20% alpha 叠加在
  `--surface` 上，墨 = 近白（`--chip-ink`）；亮主题：软底 = Arco 同家族 level-1 实档
  （`#fff7e8` / `#e8ffea`），墨 = level-8 实档（`#a64500` / `#006622`）。
  **Arco 自身的配对过不了 AA**（orange-6 压中性底实测 2.06:1），所以取同家族深一档——
  这是档位选择，不是豁免。写死的 `color: var(--warning)` 配中性底（无论底色）一律非法；
  守卫对四套主题真实合成后校 AA ≥ 4.5:1（亮主题实测 5.68:1 / 6.81:1，暗主题 8.50:1 / 8.72:1）。
- **不靠颜色单独承载信息。** 状态色必须同时有文字或图标。

---

## 3. 字号

**2026-11-27 起严格执行 Arco 排版阶梯**（用户确认「全严格」方向）：下限 12px、正文 14px、
全局行高 1.5715。此前「密度下移一档」的策略作废。

| 变量 | 字号 | 用途 |
| --- | --- | --- |
| `--oy-font-micro` | 12px | 计数徽标、时间戳、角标（Arco caption） |
| `--oy-font-meta` | 12px | 说明文字、辅助标签、导航分组 |
| `--oy-font-body` | 14px | 正文、列表项、表格单元（Arco default） |
| `--oy-font-label` | 14px | 导航条目、按钮、输入框 |
| `--oy-font-title` | 16px | 区块标题、面板标题 |
| `--oy-font-display` | 20px | 页面标题 |

- 阶梯全集 {12, 14, 16, 20, 24, 28}，`test-theme.cjs` 正则守卫钉死；6–11px 旧值 1139 处已全量升档。
- **字重只用 400 / 500 / 600**（2026-11-30 组件审计：212 处 650–850 全量归 600；Arco 编译产物的
  字重全集即 400/500/600，700+ 只在字体粗变体里出现）。
- **行高阶梯（2026-11-30）**：正文与控件一律 1.5715（Arco 全局值）；同规则字号 ≥16px 的标题行
  按 Arco Typography 档取最近档——16→1.5、20→1.4、24→1.33、28→1.29、32→1.25、36→1.23
  （如 `.page-heading h1` = 20px/1.4/600，对比页 h2 = 28px/1.29/600）。310 处杂散行高已归档。
- **禁用 `letter-spacing`**（2026-11-30 删除 114 处）：Arco 全库仅一处 0.3em 装饰字距，中文界面
  不需要字距微调；「紧凑/疏朗」用字号与字重档位表达，不用字距。`text-transform` 同理不用。
- **UA 归一化（2026-11-30）**：浏览器默认样式表也是一层。`<strong>` 的 UA 默认值是 `bolder`
  ——嵌在 600 父级里会算成 900；`<small>` 的默认值是 `smaller`——14px 父级里算成 10px，
  低于 12px 下限。声明扫描类守卫看不见这两条，基座层（`src/styles.css`）显式钉死：
  `strong, b { font-weight: 600 }`、`small { font-size: 12px }`。
- 一屏之内不要出现超过 4 级字号。
- **密度代价记录在案**：侧栏 21 项在 800px 高度窗口需要滚动；模型卡副标题等长注记更多进入
  ellipsis 截断（Arco Typography 规范行为）；每屏信息容量约降三成。这是「全严格」方向的既定取舍。

---

## 4. 间距

原子单位 **4px**（Arco 用 8px，但本产品的控件密度需要 4 的倍数）。

| 变量 | 值 |
| --- | --- |
| `--oy-space-1` … `--oy-space-10` | 4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 48 / 64 |
| `--oy-space-half` | 2（图标与文字的微调） |

- 组件内边距优先用 `--oy-space-2`（8px）、`--oy-space-3`（12px）、`--oy-space-4`（16px）。
- 区块之间的间距只用 `--oy-space-5` 以上的值。
- 相邻同类元素的间距必须小于它们的容器间距。

> `--oy-space-1..5` 早已存在，但全项目只用了 5 次——刻度定义了不等于被使用，这正是 Phase 2 要解决的问题。

---

## 5. 圆角

现状有两套圆角变量打架：旧的 `--radius` 有 6 处定义（`styles/shell-and-controls.css` 12px、`styles/workstation.css` 10px、`workspace-theme.css` 7px、`original-theme.css` 12px `!important`、`production-workspace.css` 12px、`studio-polish.css` 12px），最终生效的是那个 `!important` 的 12px——于是全项目事实上是"所有元素一个圆角"；而新体系里的 `--oy-radius` 是 6px。891 处 `border-radius` 裸值散落在 19 个离散半径上，`var(--radius)` 只被用了 17 处。

因此圆角刻度**统一到 `--oy-radius-*` 一套**，并让旧的 `--radius` 变成指向它的别名（调用点随屏迁移后删除）：

**2026-11-27 起严格执行 Arco 四档圆角**（2/4/8/999）：

| 变量 | 值 | 用途 |
| --- | --- | --- |
| `--oy-radius-xs` / `--oy-radius` | 2px | 控件（按钮/输入/选择器/徽标）——Arco 控件即 small-2 |
| `--oy-radius-sm` | 4px | 面板、弹层、对话框（Arco medium-4） |
| `--oy-radius-lg` | 8px | Arco 刻度表里的大档，**零组件使用**——2026-12-02 起不得用于任何 `border-radius`（守卫 ① 钉死） |
| `--oy-radius-full` | 999px | 胶囊、状态点（Arco circle） |

- 433 处 3–29px 旧值已归档（3→2、5/6/7→4、9–29→8、99px→999px），守卫钉死四档。
- **2026-11-30：圆角全部对齐 Arco 卡片刻度**——Arco Card 主规则是 `border-radius: none`（0），
  组件只用 0/2/4（large-8 无组件使用）。全部 8px 面板圆角归 0（`.arco-card = radius-none`），
  守卫从"四档白名单"改为逐声明扫描，只放行 `0px / 2px / 4px / 999px`。
- **别名即逃逸口 → 已封死（2026-11-30 立规，2026-12-02 收口）**：旧的圆角守卫只扫 px 字面量，于是
  `border-radius: var(--radius)`（别名 → `--oy-radius-lg` = 8px）整条绕过。守卫因此改为解析别名。
  2026-11-30 当时把「视频子系统的 8px 面板语言」登记为**冻结的偏离**（`src/video-workspace.css`
  整文件 + 共享层里的 `.video-asset-rail` / `.video-inspector` / `.movie-copilot` /
  `.movie-project-bar` / `.movie-summary-strip` / `.movie-stage`）。**2026-12-02 全局统一时该偏离
  已退役**：Arco 的 large-8 档零组件使用，而用户看到的「有的直角有的圆角」里最刺眼的一处正是
  H3 视频屏的 8px 大面板。现在任何形式（px 字面量 / `var(--oy-radius-lg)` / `var(--radius)`）的
  8px 圆角一律失败，`--radius` 别名本身已从 `tokens.css` 删除（它是逃逸口，不是档位）。
- **创作层面板 = radius-none（2026-11-30）**：Arco Card 主规则是 `border-radius: none`，
  创作层（LTX / H3 / ZImage / PhotoEdit）面板族一律 0px，包括被 `!important` 层压住的历史 8px；
  有效层在 `original-theme.css` 钉 `border-radius: 0px !important`。
- **边框宽度（2026-11-30）**：Arco 编译产物只有 1px（主体）、2px（强调边 / 活动指示）与 0，
  没有 3px+——8 处 `border-left: 3px` 状态条已归 2px。CSS 三角形箭头的 transparent 侧边属于
  几何画法（用边框画三角形），不计入宽度刻度。

### 5.1 控件高度阶梯（对齐 Arco）

Arco 编译产物实测的控件档位是 **24 / 28 / 32 / 36（4px 步进）**（`btn-size-mini..large`、
select 同梯）；**竖排菜单项是 40**（`.arco-menu-vertical .arco-menu-item` = `padding: 0 12px`
+ `line-height: 40px` + 圆角 2）。本产品的档位表：

| 档 | 值 | 用途 | 依据 |
| --- | --- | --- | --- |
| 控件档 | 24 / 28 / 32 / 36 | 按钮、输入、选择器、分段 | Arco `btn-size-mini..large` |
| 行档 | 40 | 侧栏菜单行、页签行、菜单面板内的选项行 | Arco 竖排菜单项 |
| 磁贴档 | 内容驱动 | 多行内容卡、媒体行、选项卡、参考图马赛克 | Arco 无对应组件，高度由内容决定 |
| 移动触摸带 | 44 | 手机端动作（移动端可同时承载行档 40） | 触控命中区 |
| 微元素档 | < 24 | 时间线标记、范围滑块、原生 checkbox/radio | Arco checkbox 14×14 |

| 变量 | 值 | 用途 |
| --- | --- | --- |
| `--oy-control-sm` | 28px | 小控件、紧凑工具条 |
| `--oy-control` | 32px | 创作层默认（按钮/输入/选择器） |
| `--oy-control-lg` | 36px | 制作/设置层 |

历史问题：legacy 层曾有九个相邻高度（30–39）与三套并行标准（production 38 / 创作 34 / 菜单 30），
2026-11-27 全量重新量化到阶梯上（30–35→32，36–39→36），`test-theme.cjs` 用正则守卫钉住。
30px 以下不归档——那是时间线微元素（图标、chip）的像素调优区。computed 实测：创作屏 32 为主、
设置屏 36 为主，两档分层即设计意图。

**2026-11-27「全严格」转向后，上述密度偏离全部撤销**：字号 12/14/16/20/24/28、圆角 2/4/8/999、
行高 1.5715、dialog 520px/圆角 4、tag 24 高方角、switch 40×24、checkbox 14。
**2026-11-30「不要任何豁免」之后，残留豁免清零**：媒体面（D7）随主题（预览/监视器/临时便签
全部回归主题面板，`f47ba3b`）、Arco card 0 圆角全量落地（`3416f10`）。Arco 无对应组件的区域
（时间线/素材网格等）沿用自定语言，但字面仍全部落在 Arco 档位上——区域自定 ≠ 文件豁免。

**双向执法（2026-11-30 第二轮对抗审计 P1-B / P1-E）**：旧守卫的正则只扫 30–39px，
**亚 30 全盲、40+ 全盲**，于是 22–29px 的控件（~26 处）与 40–52px 的 CTA/分段带
（~26 处）长期无人看守。现在：

- 控件高度必须落在 {24, 28, 32, 36} ∪ {40 行档} ∪ {44 移动带} ∪ 已登记的微元素族；
  **控件不适用任何豁免区**（旧文档的「30px 以下是微元素豁免区」只对微元素成立）。
- `max-height` 与 `height` 同等对待（只钉 `min-height` 是漏的）。
- textarea 是**内容档**（高度由内容决定），磁贴族走内容驱动档——两者都要求在登记册里写明。
- 原生 checkbox/radio/range 保留浏览器几何（Arco checkbox 14×14），但 CSS 里必须写成
  `input[type=checkbox]`，不得用泛型 `input` 选择器蒙混过关（本轮已把 7 处泛型选择器改写、
  6 个无引用的死类族整族删除）。
- 侧栏导航行归**行档 40**，不是 `--oy-control-lg` 36——见 §5.2 的级联裁决 A1。

### 5.2 基元组件规格（对齐 Arco 编译产物，2026-11-30）

从 Arco 编译产物（`@arco-design/web-react` dist CSS）逐条提取的组件几何。`src/components/ui/ui.css`
基元与全仓 CTA 已按此对齐，`test-theme.cjs` 逐条钉住（primitive pins）：

| 组件 | 规格 |
| --- | --- |
| 按钮 default | 高 32 / 14px / `padding: 0 15px` / 圆角 2 / **字重 400** / 行高 1.5715 / `transition: all .1s cubic-bezier(0,0,1,1)` |
| 按钮 small / large | 28（同内边距同字号）/ 36 + `padding-inline: 19px` |
| 主按钮 | **平色** `var(--accent)` + 透明边框；悬停 = 同族相邻档 `--accent-hover`（Arco 按钮悬停即 primary-5：暗主题深一档、亮主题亮一档）。**无渐变** |
| 禁用态 | `opacity: .4`（Arco 唯一禁用档，2026-11-30 起 49 处杂散透明度归档） |
| 下拉 / 菜单项 | 高 40（竖排菜单项 `padding: 0 12px` + `line-height: 40px`）/ 14px / 圆角 2 |
| 菜单悬停 | 中性 `var(--surface-2)`（Arco fill-2 惯法），**不是**着色底 |
| 菜单选中 | 字重 500 + 文字色 text-1，**不变色相**——选中态用重量表达，不用颜色 |
| 选择器输入 | `padding: 4px 12px` / 14px / 圆角 2 / 行高 1.5715 |
| 页签（tabs） | 标题 14px text-2；激活 = 主色文字 + 透明底 + 下边线 |
| 对话框标题 | 14px / 600 |
| 页面标题 | 20px / 行高 1.4 / 600（Arco Typography h5）；大标题页（对比页）28px / 1.29 / 600（h3） |
| 分段控件选中 | 软底 `var(--accent-soft)` + 主色墨 `var(--accent)`（Arco Radio-button checked：`background-color: var(--color-bg-5); color: rgb(var(--primary-6)); font-weight: 500`）——**无侧边条、无灰底**；分段容器本身是控件，2px |
| 状态 chip | Arco Tag 惯法：高 24 / `padding: 0 8px` / 圆角 2 / 12px / 字重 500 / 透明边框；警告 = `--warn-soft` 底 + `--warn-ink` 墨，成功 = `--ok-soft` 底 + `--ok-ink` 墨（§2.2） |
| Alert 卡片 | 圆角 2 / `border: 1px solid transparent` / 状态实色底（`--accent-soft` / `--warn-soft`）/ 14px 正文——状态靠底色与墨色，不靠描边 |
| 选项组（radio-button） | 选中 = 软主色底 + 主色墨 + 字重 500；组容器 2px；与「菜单行选中（字重 500 + 不变色相）」是两族，别混用 |

**CTA 渐变全量退役**（2026-11-30，`--action-from` 删除）：主操作一律平色 accent + 悬停同族相邻档，
全仓 11 处生成/品牌/导航 CTA 已拍平。`--action-to` 保留为 action 家族小字墨水（眉标/强调文字，
AA 档），不再做渐变端点；装饰性弱化一律改中性墨水档（`--muted` / `--muted-2`），不乘透明度。

**基元级联单一真形（2026-11-30 红框审计）**：`.primary-button / .secondary-button / .danger-button`
在三层级联里都有定义（creation-workspaces → workspace-theme → original-theme `!important`）——
三层必须携带同一 Arco 形状（32/14px/0 15px/2px/400），因为运行时以 `!important` 层为准；
`original-theme.css` 头部的 `--oy-*` 别名块同理是**实际生效层**（`--oy-hover/--oy-selected` =
surface-2、`--oy-accent-hover` = accent-hover 必须在这里也成立，只在 tokens.css 写是死码）。
按钮状态惯法：primary 悬停 = accent-hover；primary 禁用 = **洗 accent 底**（accent-soft + text 墨水，
对应 Arco light-3 惯法）而非灰替换；secondary 悬停 = 中性 fill-3，不着色。顶栏控件 32 高
`align-self: center`，不被 58px 顶栏 stretch 成 48px。

**控件/磁贴圆角二分法（2026-11-30 全量清剿，148+30 处）**：Arco 编译产物里 btn/input/
select/menu-item/tag **全部是 radius-small(2px)**；4px 只属于面板刻度。因此——

- **控件（button/input/select/textarea 及一切动作按钮、分段、页签、菜单行）一律 2px**；
  chip/badge/kbd 一律 2px（Arco Tag = radius-small，§5 徽标注释一致）。
- **4px 磁贴白名单**（多行内容卡/媒体行/选项卡，改动需守卫同步）：continue-mode/method
  选项卡、草稿本工具栅格与目标卡、角色项目行与缩略图、create-presets、媒体列表行、
  时间线剪辑卡、圣经条、参考图马赛克、创作工具条。img 缩略图保持 4px。
- 守卫逐声明执行二分法；侧栏 nav-button（菜单项惯法）也归 2px。
- 同轮归档：四处 29px 控件高度（影片传输/书签动作/媒体面板头/检查器输入）→ 28px
  （29 是钻「亚 30 微元素豁免区」的空子，控件不适用该豁免）。

**双向圆角法（2026-11-30 第二轮对抗审计 P1-C）**：旧守卫是**单向**的——只拦"控件的 4px"，
控件的 **0px 全部放行**，于是 59 条 0px 控件规则/17 个文件长期存活（`video-compare.css`
的 `.video-compare-open`、photo-edit/ltx-ripple 的 reset/cancel/field 系、各
`.mode-tabs button`、original-theme 的 nav-button 0px 钉……）。根因是守卫的控制检测正则
只在"控件关键词恰好是类名最后一段"时才命中，`.foo button`、`input:not(...)` 全都看不见。
现在：

- 控件（button/input/select/textarea 及一切动作按钮、分段、页签、菜单行）**只能 2px**；
  **0px 一律非法**（Arco 的 0px 是卡片刻度，不是控件刻度）。本轮 59 条 0px 规则全部归 2px，
  最后一条（草稿本提示词编辑器 textarea）也在本轮归位。
- 4px 仍只属于已登记的磁贴族（改动需守卫白名单同步）。
- 多值简写（`2px 4px 0 0`，贴边页签的形状）允许，但每个值仍须落在 0/2/4 刻度上。
- 守卫按**规则主语**判定控件：`.ai-chat-panel > form button`、`input:not(...)`、`.foo input`
  都算控件；原生 `input[type=checkbox|radio|range]` 例外（保留浏览器几何）。

**控件文字档（2026-12-02 输入/下拉字体全站普查）**：Arco 编译产物里控件文字只有一档——
`.arco-input` / `.arco-select-view` = **14px / 400 / 行高 1.5715**；mini 档（24px 高）12px；
全 bundle `font-size:16px` 出现 **0 次，控件没有 16px 档**。旧实现两条根因：①基线层
`button, input, textarea, select { font: inherit }` 让控件吃掉 label 的 12px/600——字号随
标签漂移；②旧基线用 `input[type='text']` 属性选择器，裸 `<input>` 全部漏网。收口：基线层
`shell-and-controls.css` 钉 `input, textarea, select { font: 400 14px/1.5715 var(--oy-font-family) }`
（`button { font: inherit }` 保留——按钮文字属上表按钮行，不在此档），17 个 CSS 文件约
60 条组件级 font 声明清除（组件层声明特异性更高，会覆盖基线让档位失效）；移动端路由共用
同一基线，无单独档。**高度耦合**：14px × 1.5715 = 22px 行盒，32 档 = 竖 padding 4px、
36 档 = 6px、28 档 = 2px（各含 1px 边框 ×2）。注册例外（守卫钉死不得删）：

- **24px mini 档保留 12px**：`.status-bar-attention select`、`.bookmark-list article label input`
  （书签时间码，等宽）——Arco btn/input-size-mini = 24 高 / 12px。
- **可编辑标题档**：`.continue-editor-heading input` = 20px / 600 / 1.4（Arco Typography
  editable h4 惯法；旧写法 `font: 600 20px/1.4 inherit` 是无效简写，被浏览器整体丢弃）。
- **等宽提示词族**：视频提示词弹窗 / 草稿本 / H3 调试 textarea 用 `ui-monospace` 家族，
  字号一律 14px。

验收：CDP 全站 18 屏 1579 行普查，单行文本控件字体偏离 0、高度脱档 0（普查前 49 处偏离：
12px 24 处、600 字重 18 处、16px 5 处，另有 12→14 涨高挤出的 30px 脱档 1 处——影片剪辑
movie-search，28 档 padding 归位）。守卫（test-theme.cjs 控件文字档段）12 条变异全咬。

**级联裁决：改有效层，不改登记册（2026-11-30 第二轮对抗审计 P1-A）**

审计指出"某层存在登记形状"不等于"运行时是那个形状"——旧守卫验证的是**存在性**，不是
**有效性**。三处级联矛盾按**改有效层**裁决（登记册描述设计意图，有效层才是运行时）：

| # | 矛盾 | 裁决 | 落地 |
| --- | --- | --- | --- |
| A1 | 侧栏 nav-button 在 5 个文件各写一份高度（32/36/40/42），谁生效取决于导入顺序 | 有效层收口：**只有** `src/styles/navigation.css`（最后一个导入）声明 nav-button 的高度与圆角 | 其余 4 个文件的重复声明全部删除；`navigation.css` 钉 `min-height: 40px !important`（行档）+ `border-radius: 2px !important` |
| A2 | 激活页签被 `original-theme.css` 铺 `background: var(--accent-soft) !important`，与登记的"透明底 + 下边线"相反 | 删掉该 `!important` | 激活态 = 透明底 + 主色文字 + 2px 下边线；守卫新增"任何层都不得给 `.ui-tabs-trigger` 铺底色" |
| A3 | 按钮族 0px vs 2px 内战（`studio-polish.css` 的 0px 与 `original-theme.css` 的 2px `!important` 同时存在，两个提交互相矛盾） | 有效层钉死：winner 层一次性钉住 primary/secondary/danger/icon 全族 2px | `original-theme.css` 新增 secondary/danger/icon 的 `border-radius: 2px !important`；`studio-polish.css` 与 `production-workspace.css` 的 0px 删除 |

**形状 = 存在 + 有效（2026-11-30 第二轮）**：守卫新增有效层钉子——侧栏行的 40/2 只允许在
`navigation.css` 声明（其余文件出现 nav-button 高度即失败）；任何层不得给页签触发器铺底色；
winner 层必须钉住次级/危险/图标按钮的 2px 圆角。**改 CSS 后必须用 CDP 量 computed 值确认，
不靠推理**——本轮正是靠 computed 值发现"original-theme 的 42px/0px 其实是死码"、以及
"secondary 按钮并没有被 original-theme 的 2px 救到，它渲染的是 0px"。

### 5.3 LTX 2.5 创作屏实测复核（2026-11-30）

需求方给了三张亮色主题下的 LTX 2.5 工作区截图，问「布局、组件、按钮是否符合整个设计规范」。
做法是逐个疑点用 CDP 量 computed 值（不靠推理），再对照登记册裁决——**改有效层，不改登记册**。
本轮 9 处实测缺陷全部落地并被守卫钉死：

| # | 现象（实测） | 根因（有效层） | 裁决 |
| --- | --- | --- | --- |
| 1 | 吸底生成栏深藏青 `rgba(0,26,77,.96)`，正文 1.06:1 / 小字 2.14:1 读不出 | `visual-system.css` 的 `.composer-panel > .generate-bar`（0,2,0）压过 `workspace-theme.css` 的 `.generate-bar`（0,1,0） | 吸底栏改 `background: var(--surface)`；正文 16.1:1 / 小字 7.1:1 |
| 2 | 「请更新 ComfyUI 节点」chip `#ff7d00` 压中性底 = 2.06:1 | 写死 `color: var(--warning)` + 中性底 | 走状态配对 token（§2.2）：`#a64500` / `#fff7e8` = 5.68:1 |
| 3 | render-health 卡片 0px 圆角 + 硬编码黄边 | `workstation.css` 写死值 | 改 Arco Alert 惯法（§5.2）：圆角 2 + 透明边 + 状态实色底 |
| 4 | `<strong>` 字重 700 / 900 | UA 默认 `bolder`，嵌在 600 父级里算成 900 | 基座层钉 `strong, b { font-weight: 600 }`（§3） |
| 5 | 「正在连接 ComfyUI…」10px | UA 默认 `smaller` | 基座层钉 `small { font-size: 12px }`（§3） |
| 6 | 「渲染预设」下拉被截断（60px 高 / 173px 截断 / 字重 600） | `#ltx-preset { min-height:40px; font-weight:600 }` + 两列栅格拉伸 | 选择器归 36px 控件档 + 字重 400 + 单列栅格，全文显示 360px |
| 7 | 文字/图片模式切换选中态是灰底 | 三层竞争 + `!important` 缺口 | Arco Radio-button checked 惯法：软主色底 + 主色墨（§5.2），实测 `#e8f3ff` / `#165dff` = 5.19:1 |
| 8 | 「无对白 仅环境声」磁贴 4px 圆角 + 蓝底绿框 + 900 字重 | `creation-workspaces.css` 写死值 | 磁贴归 2px + 同族边框 + 字重 600 |
| 9 | 面板 8px 圆角 | `original-theme.css` 的 `!important` 压过 `studio-system.css` 的 0px | 面板族在有效层钉 `border-radius: 0px !important`（§5） |

同轮把创作层的写死藏青/炭色清零（`workstation.css` 16 处改为 token 派生：主按钮投影、
输入聚焦环、空画布蓝晕、参考摘要卡、标题栏连接芯片等），并补三条盲区守卫：圆角别名解析
（`var(--radius)` → 8px 逃逸口）、UA 归一化、状态配对 AA（四主题真实合成）。新规则全部
过了变异测试（注入违规 → 确认会咬）。

**本轮未落地、登记为后续项**：创作层与共享层里还留着一批半透明深色铬（移动端顶栏、媒体仓、
提示条、旧提示卡——`creation-workspaces.css` / `feature-workspaces.css` / `movie-and-mobile.css` /
`shell-and-controls.css` / `production-workspace.css` / `scene-composer.css`），
亮主题下这些仍是深色面。名单与口径见 `AGENTS.md` 的 TODO。
（视频子系统的 8px 面板语言当时登记为后续项——**已于 2026-12-02 由 §5.4 收口退役**。）

### 5.4 圆角角色律（2026-12-02 全局统一）

需求方指出「有的页面边框是直角，有的是圆角」，要求按 Arco 规范统一。做法与 §5.3 同款：
先把 Arco 官方编译产物的圆角真值量出来，再用 CDP 逐屏普查运行时的 computed 圆角，
按**角色**（而不是按「哪一层最后写」）重新分配，最后把角色律写成守卫。

**Arco 真值**（实测官方 bundle）：刻度为 `none 0 / small 2px / medium 4px / large 8px / circle 50%`；
`.arco-card` = **none(0)**；`.arco-modal` / `.arco-dropdown-menu` / `.arco-select-popup` /
`.arco-cascader-popup` / `.arco-notification` = **medium(4)**；`.arco-tooltip-content` /
`.arco-message` / `.arco-alert` = **small(2)**；`.arco-btn` / `.arco-input` / `.arco-select` /
`.arco-tag` = **small(2)**。**large(8px) 零组件使用**——它只是刻度表里的一档。

**角色律**（本项目据此分配圆角）：

| 角色 | 值 | Arco 依据 |
| --- | --- | --- |
| 页面容器 / 卡片 / 舞台 / 条 / 行 | **0** | `.arco-card` = radius-none |
| 浮层：modal / dialog / dropdown / select-popup / notification | **4** | `.arco-modal` 等 = radius-medium |
| 控件与徽标：button / input / select / toggle / tab / chip / badge / tag / kbd / tooltip / alert | **2** | `.arco-btn` / `.arco-tag` / `.arco-tooltip-content` 等 = radius-small |
| 媒体磁贴 / 缩略图 / 媒体落点 | **4** | Arco 无对应组件，取产品磁贴档 |
| 圆 / 胶囊 | **50% / 999** | `.arco-avatar` / 状态胶囊 |

唯一例外：**窄屏铺满的弹层回到直角**（Arco Drawer 全屏无圆角），例如
`.continue-modal` / `.character-candidate-modal` / `.clip-master-modal` / `.tips-modal` 的
`max-width:680px` 变体。

**改了什么**（131 处有效层修改 + 4 处补充）：

| 族 | 改前 | 改后 | 条数 |
| --- | --- | --- | --- |
| H3 视频屏页面容器（`.video-prompt-panel` / `.video-preview-stage` / `.video-asset-rail` / `.video-inspector` / `.video-keyframe-strip` / `.video-generate-bar` / `.reference-source-panel`） | 8px | 0 | 8 |
| 共享层的 `var(--radius)` 逃逸口调用点（`.movie-copilot` / `.movie-project-bar` / `.movie-summary-strip` / `.movie-stage` / `original-theme.css` 的 `!important` 版） | 8px | 0 | 5 |
| 手写浮层（31 个弹窗容器） | 0px | 4 | 31 |
| 视频子系统的浮层（`.video-prompt-modal` / `.video-scene-dialog` / `.video-syntax-dialog` / `.h3-tag-context-menu` / `.create-production-menu`） | 8px | 4 | 5 |
| 伪装成面板的 4px（`.character-setup-panel` / `.character-master-card` / `.character-reference-set` / `.sol-runtime-panel` / `.movie-timeline` / `.continue-handoff` / `.scene-analysis-review` / `.scene-context-card` / `.production-run-settings` / `.character-inspector-advanced` 等） | 4px | 0 | 41 |
| 伪装成控件的 4px（`.working-seed` / `.gpu-meter` / `.workspace-navigator-search` / `.navigator-result-icon` / `.navigator-result-engine` / `.project-feedback` / `.character-favorite` / `.titlebar-action` / `.titlebar-mobile-menu` / `.scene-status` / `.prompt-health` / `.reference-limit-warning` 等） | 4px | 2 | 55 |
| `.ui-tooltip-content`（Arco tooltip = small） | 4px | 2 | 1 |
| 行内 `code` 片段（Arco Tag = small） | 4px | 2 | 3 |
| `--radius` 逃逸口别名本身 | 存在 | **删除** | 1 |

**实测前后**（21 屏运行时普查，CDP computed 值）：

| 圆角 | 改前（类数） | 改后（类数） |
| --- | --- | --- |
| 8px | 2 | **0** |
| 4px | 21 | **9**（全部是媒体磁贴：`.ripple-source` / `.ripple-frame` / `.photo-edit-image-picker` / `.character-add-reference` / `.character-add-tile` / `.video-generate-thumb` / `.continue-script-item` / `.character-project-list` 行 / `.scratchpad-destinations` 目标卡） |
| 2px | 42 | 48 |
| 50% / 999px | 12 | 12（圆与胶囊，不动） |

浮层打开态实测：手写弹窗 `.workspace-search-dialog` 与 `.tips-modal` 改前 0px、改后 **4px**，
与 Radix 的 `.ui-dialog-content` / `.ui-select-content` / `.ui-dropdown-content` 一致——此前
「同一个查找器两种圆角」是同屏可见的割裂。

**新增守卫**（`scripts/test-theme.cjs`，全部过了变异测试——注入违规 → 确认会咬）：

| 规则 | 内容 |
| --- | --- |
| ① 无 8px | 任何形式（px 字面量 / `var(--oy-radius-lg)` / `var(--radius)`）都不得解析到 8px；`--radius` 别名不得重新定义 |
| ② 浮层族恒 4px | 容器级浮层选择器（自动发现）必须 4px；窄屏铺满变体必须是 0px |
| ③ 角色登记表 | 登记的面板（0）/ 控件（2）选择器不得改档 |
| ④ 磁贴族恒 4px | 磁贴不得降档；磁贴内部的图标/文字行不算磁贴本体 |
| ⑤ 徽标主体判定 | 既有 chip 守卫从「词匹配」改为「主体判定」——`.h3-tag-context-menu` 这类名字带 tag 的浮层不再被误判为徽标 |

**不对称圆角的口径**（普查补遗）：左邻接提示条（`border-left:2px` 的注记，如
`.render-extras .field-help` / `.advanced-sampling-note` / `.wardrobe-accessory-moved`）、
聊天气泡的朝向角（`.movie-chat-message`）、半圆标签（`0 999px 999px 0`）、贴边输入组
（`.path-input button`）保留**功能性的角差**——这些不是「直角圆角不统一」，是 Arco 同样
存在的「指向性形状」（Alert 侧条、气泡尾巴）；数值本身都已落在 {0,2,4,999} 刻度内。
失效的 `2px 4px 0 0`（scene-composer 的视图页签残留，生效层是 2px）已归一。


---

## 6. 阴影与层级

| 变量 | 值 | 用途 |
| --- | --- | --- |
| `--oy-shadow-1` | `0 2px 5px rgb(0 0 0 / 10%)` | 卡片浮起 |
| `--oy-shadow-2` | `0 4px 10px rgb(0 0 0 / 14%)` | 下拉、气泡 |
| `--oy-shadow-3` | `0 8px 20px rgb(0 0 0 / 20%)` | 对话框、抽屉 |
| `--oy-shadow-popover` | `0 16px 42px rgb(0 0 0 / 48%)` | 浮层（已有，亮色主题单独覆盖） |
| `--scrim` | `rgb(0 0 0 / 78%)` | 对话框/弹层遮罩（**唯一拼法**，2026-11-30） |
| `--oy-focus-ring` | `0 0 0 2px var(--oy-focus)` | 键盘焦点 |

**纱罩只有一种拼法（2026-11-30 第二轮）**：同一"夜间纱罩"此前有三种写法并存——`:root` 钉的
`--scrim: rgb(0 0 0 / 78%)`、`continue-modal-backdrop` 的字面 `#000b`（73%）、
`continue-source-modal-backdrop` 的字面 `rgb(0 0 0 / 78%)`、`ui.css` 的
`var(--scrim, rgb(3 8 12 / 78%))` 死回退。现在全部走 `var(--scrim)`，字面回退删除
（回退永远走不通，且带色偏）。

层级（z-index）必须用变量，禁止裸值——**全部 90 处已收口（2026-11-30）**。阶梯分三段，
语义互不混用：

| 变量 | 值 | 用途 |
| --- | --- | --- |
| `--oy-z-base` | 0 | 组件内底层 |
| `--oy-z-local-1..9` | 1–9 | 组件内层叠带（只在自己的层叠上下文里比较，数值沿用收口前的既有相对次序，换 token 不翻转任何先后关系） |
| `--oy-z-underlay` | 50 | 让位层：工作区画布让出浮层时下沉 |
| `--oy-z-sticky` | 100 | 吸顶层：顶栏、移动端顶栏 |
| `--oy-z-panel` | 200 | 面板层：工作区画布、剪辑工作区 |
| `--oy-z-popover` | 300 | 浮层：菜单、自动补全、预览、启动器、AI 聊天 |
| `--oy-z-backdrop` | 400 | 全屏遮罩：所有 `*-backdrop` |
| `--oy-z-drawer` | 500 | 抽屉：移动端侧边栏（须高于自身遮罩） |
| `--oy-z-toast` | 600 | 全局提示条（须高于遮罩，同 Arco message 层） |
| `--oy-z-dropdown` | 1000 | 下拉、菜单、气泡（Arco trigger） |
| `--oy-z-modal` | 1001 | 对话框遮罩（Arco modal-mask） |
| `--oy-z-modal-content` | 1002 | 对话框内容 |
| `--oy-z-affix` | 1003 | tooltip / 吸边浮层（浮在对话框之上） |
| `--oy-z-message` | 1004 | 全局消息 |
| `--oy-z-overlay` | 1005 | 全屏 overlay（视频对比、续接弹层） |

- 同档遮罩（如角色候选巡检 95 与参考确认弹层 70 收口前分属两档）现在共享
  `--oy-z-backdrop`，先后交给 DOM 顺序决定——修复了角色工作区里「确认弹层被候选
  遮罩压住」的真实层叠缺陷。
- `z-index: auto` 是 CSS 关键字（不建立层叠上下文），不是层级值，不受本条约束。
- 守卫（`scripts/test-theme.cjs` ⑤）强制：任何 CSS `z-index` 必须是 `var(--oy-z-*)`
  或 `auto`；TSX 内联 `zIndex` 一律禁止；tokens.css 里定义的每一档都必须有真实调用点
  （§9.5：定义了没人用的 token 同样算违规）。

---

## 7. 动效

| 变量 | 值 |
| --- | --- |
| `--oy-duration-1` | 0.1s |
| `--oy-duration-2` | 0.2s |
| `--oy-duration-3` | 0.3s |
| `--oy-duration-4` | 0.4s |
| `--oy-ease-standard` | `cubic-bezier(0.34, 0.69, 0.1, 1)` |

- 动效只回答"发生了什么"：展开、收起、确认、加载。
- 不做入场滚动、不做渐变装饰、不给每个卡片加悬停动画。
- **时长阶梯强制（2026-11-30 守卫重写后）**：扫描覆盖全部单位拼法
  （`.2s` / `0.2s` / `2.8s` / `4s` / `400ms` / `-.2s`——旧正则只看得见点前导小数秒）。
  - **过渡**：只允许 {0.1, 0.2, 0.3, 0.4}s（= `--oy-duration-1..4`）。
  - **动画**：只允许 Arco 官方动画时长集合 {0.1, 0.2, 0.4, 0.5, 0.8, 1, 1.5, 2}s
    （编译产物实测档位）。
  - **环境循环族**（studio-rainbow-flow 一类持续播放的装饰循环）：单独登记
    {4, 7, 10, 11, 12}s——不属于交互微动效阶梯，Arco 自身也没有对应档位；这是
    声明的类别，不是逐处豁免。19 处散落值已归档（1.4/1.6/1.65→1.5、1.8/2.2/2.4/
    2.8→2、3.2/3.8→4）。
  - **delay** 是伪装的时长：绝对值走同一并集（-.2/-.4/-.1）。
  - `.01ms` 只出现在 `prefers-reduced-motion: reduce` 块里，是禁用习语。
  - 色彩类过渡用 Arco 按钮曲线 `cubic-bezier(0, 0, 1, 1)`。
- **缓动曲线族（2026-11-30）**：只允许 `cubic-bezier(0,0,1,1)`（线性块）、
  `cubic-bezier(0.34,0.69,0.1,1)`（主曲线）、`cubic-bezier(0.3,1.3,0.3,1)`（弹性）。
  `ease` / `ease-in-out` / 自定义三次贝塞尔一律被守卫拦下。
- **透明度词汇（2026-11-30）**：静态 {0, 0.4（禁用）, 1} + 动效 {0.1, 0.2, 0.3, 0.8}——即 Arco
  编译产物的全部取值。禁用态统一 0.4；「弱化」不用乘透明度，改中性墨水档（`--muted-2`）。
- `prefers-reduced-motion: reduce` 时全部关闭。
- 高频刷新（帧率、计时器）不进 `aria-live`。

---

## 8. 布局

### 8.1 外壳

```
┌──────────────────────────────────────────────────────────┐
│ 标题栏 42px：品牌 · 搜索 · 采样遥测 · 连接状态             │
├────────────┬─────────────────────────────────────────────┤
│            │                                             │
│  侧栏      │  主区                                       │
│  218px     │                                             │
│            │                                             │
└────────────┴─────────────────────────────────────────────┘
```

侧栏可折叠到 66px 图标轨；窗口窄于 900px 时自动收起，窄于 680px 时改为抽屉。

### 8.2 侧栏信息架构（Phase 1 已落地）

```
创作
  准备
    草稿本
  视频
    H3 视频
    续接视频            H3
    LTX 2.5
    LTX Ripple
  图片
    H3 图片
    Z-Image
    图片编辑            FireRed
  音乐
    ACE-Step
    Music 3
素材
    角色
    发型
    服装
    配饰
    地点
    参考图准备          BiRefNet
作品
    队列
    媒体库
    片段工坊
    影片剪辑
```

- 顶层分组：**创作**（生产）/ **素材**（可复用资产）/ **作品**（成品），设置固定在侧栏底部。
- 创作内部按**产出物类型**再分：准备 / 视频 / 图片 / 音乐。
- 引擎名只在条目名里没写引擎时，作为右侧的静默副标注出现（当前只有 3 处）。
- 分组标题是一根 1px 细线 + 一个词；子分组标题只是一个更轻的词。层级靠留白与字重建立，不靠颜色。
- **不使用**全大写英文眉标、字距拉开的标签、中点分隔的元信息串。

### 8.3 查找器（Ctrl/Cmd K）

侧栏是"我常去哪"，查找器是"我现在要做什么"。后者按分组平铺成卡片：图标 + 名称（+ 引擎副标注）+ 一句话说明。搜索同时匹配名称、说明、别名与分组。

### 8.3.1 分区页签（Phase 3 已落地）

工作区内部的分段导航（创作屏的素材来源 / 描述镜头 / 渲染设置 / 渲染结果，角色屏的身份 / 设计 / 参考图）遵守三条：

- **段名是主行。** 页签上方一行 11px 的阶段词（来源 / 创作 / 设置 / 结果）是辅助定位，下方 13px 的段名（素材来源 / 描述镜头 / 渲染设置 / 渲染结果与后续）才是内容本身。**不允许用比正文更小的字写出最重要的信息。**
- **一个分区只有一个名字。** 页签上的段名、面板标题、面板内的分组标题必须一致；此前创作屏的"设置"分区同时叫过"输出与画质""渲染设置"两种名字。
- **窄屏隐藏的是阶段词，不是段名**（≤1180px 收起 11px 那一行）。

### 8.4 页面标题

页面标题只留两行：**工作区正式名** + **一句说明**。

```
H3 视频
用文字、图片或参考图生成视频，支持 T2V、I2V、Ref2VA。
```

- 不加眉标。原来的「创作 · MINIMAX H3」「续接 / H3」这类小标签既重复了工作区名，又用中点拼出元信息串，是模板化写法，已全部移除。
- 标题用工作区正式名，不再出现第二个名字（曾有「视频创作」「音乐创作」「生成图片」「图片 · H3-Image」四种写法）。
- 确实带独立信息的标签可以保留，但要写成词而不是串（例：全局地点库、本地 ComfyUI）。
- **排版规格（2026-11-30）**：页面标题 = 20px / 行高 1.4 / 字重 600（Arco Typography h5 档,
  `.page-heading h1` 已钉）；大标题页（视频对比页）= 28px / 1.29 / 600（h3 档）。标题不用
  `clamp()` 动态字号——守卫现在真的拦：`font-size: clamp()/calc()/min()/max()`、
  `font:` 简写里的字号、以及 ≥40px 裸值都在扫描分支里（此前审计实测过该声明为假，
  守卫看不到 clamp；2026-11-30 盲区闭合后此条恢复为真）。
- **H3 视频的页头由工具条身份块承载（2026-12-02，同日被下一条取代）**：该屏是全出血工作区（隐藏应用
  titlebar 与 status-bar），没有 `.page-heading` 条带；此前身份只是 14px 工具条标签，
  全屏没有 20px 页标题——是唯一缺页头的创作屏。现在 `.video-mode-identity` 即页头：
  语义 `<h1>`、同一 20px/1.4/600 规格、文案与目录册一致（「用文字、图片或参考图生成
  视频，支持 T2V、I2V、Ref2VA。」），副标题 12px muted、窄屏截断。不另加条带：
  分区页签 + 每区 intro 已是两层标题，再叠一层页头条带就是三层。守卫钉
  `.video-mode-identity h1` 规格（变异测试过）。
- **页头原点律（2026-12-02）**：页头标题块（`.page-heading > :first-child`）`align-self:
  flex-start`——h1 恒落内容列原点 (244, 72)，右侧动作槽（`.heading-actions`/状态徽标）
  垂直居中于标题块，不把标题往下挤。页头不再写眉标/导语行（Ripple「首帧到全帧」、
  片段工坊「编辑 / 拼接 / 提取」、草稿本「提示词工坊」等全部删除）。
- **H3 视频回归全站统一 header（2026-12-02 二次修正）**：用户看图指出「header」指的不是
  页标题字号，而是 H3 图片等屏顶部那条标准 header 条（工作区名 + 项目 + 查找设置 +
  对比 + 引擎状态）。此前该屏把标准 titlebar 整个 `display:none` 换成自造 ModeBar，而
  ModeBar 缺「查找设置」，形态也不同。修正：**删除 ModeBar，H3 视频直接用标准
  titlebar + StudioTopBar**（与其他屏同一 DOM、同一规则——`.video-shell-active >
  .titlebar > :not(.studio-topbar) { display:none }` 与 studio 视图同款）；清空按钮与
  modelReady 感知的引擎状态通过 StudioTopBar 的可选 props 带入；页标题落回内容区
  标准 `.page-heading`（`.video-page-heading` 只补壳内排布，字号/行高单一来源）。
  壳网格从 `52px 1fr 64px` 改 `auto 1fr 64px`，titlebar 四屏实测同为 48px。守卫四条
  钉（titlebar 不隐藏、单一来源规则在、页头排布、副标题墨水），变异测试全咬。
  同日页边距统一后：壳自带 24px 内缩（`.video-workspace-shell` padding
  `var(--oy-space-6) var(--oy-space-6) 0`），页头只留光学 2px + 下分隔距，
  h1 与标准族同落 (244, 72)。

### 8.5 焦点与键盘

- 所有可交互元素有可见焦点环（`--oy-focus-ring` 或 `outline: 2px solid var(--oy-focus)`）。
- 查找器支持 ↑ ↓ 选择、Enter 打开、Esc 关闭。
- 图标按钮必须有 `aria-label`。

---

## 9. 模块规范化

### 9.1 单一来源

`src/lib/workspaceCatalog.ts` 是唯一的工作区清单，每条记录包含：

| 字段 | 含义 |
| --- | --- |
| `id` | 稳定唯一标识，用作 React key |
| `view` / `engine` | 路由目标（音乐工作区按引擎分叉） |
| `label` | 正式名称，全产品只用这一个 |
| `engineLabel` | 名称里没写引擎时才出现的副标注 |
| `description` | 一句话说明，写给正在挑工具的人 |
| `aliases` | 搜索别名，不显示 |
| `group` / `subgroup` | 分组依据（产出物类型） |
| `icon` | 图标键，映射表在 `src/components/workspaceIcons.ts` |

侧栏、查找器、搜索索引、顶栏标签、状态栏、项目管理器全部读这份清单。任何新增工作区只改这一个文件。

### 9.2 命名规则

- 一个工作区只有一个名字；不再出现"侧栏叫 A、查找器叫 B"。
- 名字优先写**用户要做的事**；当工作区本身就是某个引擎时，直接用引擎名（`LTX 2.5`、`H3 图片`）。
- 引擎名写法必须与 `docs/locale/glossary.md` 的"品牌与型号（keep）"完全一致（大小写与连字符敏感）。
- 中英混排时，中文与英文、数字之间留一个空格。

### 9.3 文案规则

- 动作 = 动词 + 名词（"保存项目"，不是"提交"）。
- 一个动作全程同名：按钮叫"导出"，提示就叫"已导出"。
- 面向最终用户：说用户理解的话，不说系统怎么实现的。
- 不写"您"。
- 错误要说清发生了什么、怎么解决，不道歉、不含糊。
- 空状态是邀请，不是情绪。

### 9.4 明确禁止的模板化写法

- 全大写 + 拉字距的眉标标签。
- 用中点拼出来的元信息串（`A · B · C`）。
- `WORD — fragment` 式的标签。
- 用近黑（`#0B0B0B` / `#111`）代替纯黑。
- 拿等宽字体做小号数据标签。
- 在链接或按钮文字后面追加 `→`。
- 所有元素一个圆角、统一 `rgba(0,0,0,.1)` 阴影、渐变做装饰的卡片墙。
- 把多段事实拼成一串、用竖线或中点分隔再显示（`H3: … | VAE: … | TE: …`）。状态条只放一个短事实，完整清单按行列出；放不下就展开看，不要截断。

### 9.5 刻度只有一套

- 全项目只有 `--oy-*` 一套刻度词表。新增刻度加到 `src/styles/tokens.css`，不要再引入 `--sp-*`、`--fs-*`、`--r-*` 之类的第二套前缀。
- 旧的 `--radius` 是 `--oy-radius` 的别名，调用点迁移完成后删除它的 6 处定义。
- 定义了不等于被使用：刻度变量若在一屏之内没有调用点，就说明那一屏还没迁移，不要留着当摆设。
- 迁移按屏推进，不做全项目机械替换——把 12px 批量换成 `var(--oy-space-3)` 不会让产品更好用，只会让 diff 变大。
- **颜色档位也只有一套**：`scripts/arco-palette.json`（Arco 官方档）+ `scripts/arco-neutral.json`
  （本产品登记的中性档）。任何新的颜色字面必须落进这两份登记表之一，或先改登记表——
  不允许"先写着，回头再归档"。

---

## 10. 迁移路线

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| Phase 1 | 导航单一来源、按产出物分组、统一命名、侧栏与查找器重做、页面标题去掉眉标 | ✅ 已落地（`64565b3`） |
| Phase 2 | 刻度就位：在 `--oy-*` 词表上补齐字号 / 间距 / 圆角 / 阴影 / 层级 / 动效刻度；`--radius` 收编为 `--oy-radius-lg` 的别名 | ✅ 已落地（`15cdb8e`） |
| Phase 3 | 试点屏 **H3 视频**：分区命名统一、页签层级重排、GPU 路由改成结构化清单、该屏字号 / 圆角 / 已在刻度上的间距落到刻度 | ✅ 已落地（`41cba91`） |
| Phase 4 | 逐屏铺开到其余 24 个含裸字号的 CSS 文件。**验收标准（2026-11-27 用户确认）：每个屏在「蓝色（Arco 暗色）」与「亮色（Arco 亮色）」两主题下读起来正确**——其余主题保持绿，但以这两主题为准 | ⬜ 进行中 |

在 Phase 4 之前已完成的两步全局统一：

| 步骤 | 内容 | 状态 |
| --- | --- | --- |
| 标题层级 | `.page-heading h1` 五份竞争规则合一到 `--oy-font-display`；角色屏补语义 h1；续接屏规则链收编；其设置栏 h2 从 10px+uppercase 改回 13px 段标题 | ✅ 已落地（`c483489`） |
| 页面外框 | `.create-page/.standard-page` 从 10 处定义（6 条基础 + 7 条死断点）收成一条：`padding: var(--oy-space-6) var(--oy-space-6) var(--oy-space-8)`，宽 1720px 居中；`--space-panel` 收编为 `--oy-space-panel`（定值 24px，替换 `clamp(20px,1.7vw,30px)`——实机 25.16px 落在半像素上）。改完 1480–480px 六个宽度下分数边距为 0，面板边缘全部落整数 | ✅ 已落地 |
| 页边距全站统一（2026-12-02） | 用户指出各屏内容区左上角起始位置不一致。普查 21 屏：14 屏 h1 已落 (244,72)，7 屏异类（H3 视频 12px、续接 22px、Ripple 26/28px、图片编辑 27/28px、片段工坊 12px、影片剪辑 0px、草稿本 38px clamp）。收编：①异类屏全部挂 `.standard-page`（Ripple/图片编辑/续接/草稿本），删各自私有外框与页头规则，页头走标准 `.page-heading`；②H3 视频壳 `.video-workspace-shell` 自带 `var(--oy-space-6)` 内缩（页头只留光学 2px）；③片段工坊 12/18px → `--oy-space-6`；④影片剪辑 `.movie-integrated` 行头改标准 `.page-heading` + 24px 内缩。页头标题块 `align-self: flex-start` 钉死原点（h1 恒落 (244,72)，与右侧动作槽高度无关）。眉标/导语行删除（Ripple kicker、图片编辑 eyebrow、片段工坊 eyebrow、草稿本 kicker——登记册 §8.4「不加眉标」）。死令牌 `--ripple-kicker`/`--photo-edit-eyebrow` 删除。窄屏：standard-page 家族落 §8.4 的 16/12px；H3 视频/片段工坊/影片剪辑全出血壳保持 24px。守卫钉 7 条变异测试全咬 | ✅ 已落地 |
| 第二强调色 | 非影片屏上的 `--identity-movie` 紫色全部收编：Z-Image/H3 图片模式图标未选中态紫/青 → `--muted`；设置 GPU 路由选中卡紫框紫渐变 → accent 系 `color-mix`；状态栏渲染估时 → `--info-accent`；场景编排下区四色顶边（蓝/紫/蓝/黄）→ 单条 `--line-strong`；参考图构图徽标 → `--info-accent`；标题栏模式微件硬编码紫 → accent。删死样式：`.h3-pro-review-toggle`/`.h3-pro-refine-control`（TSX 无引用）、`.file-pill strong`、`.movie-summary-strip`、`.runtime-meter i`、被 `!important` 全量压制的 `--spectrum` 渐变边框组与定义。紫色现在只活在影片身份家族（`.movie-editor-standalone`、`--playhead`、`--asset-*`、D15 登记的生成 CTA 彩虹渐变）。四主题 × 四屏 computed 扫描紫色残留为 0 | ✅ 已落地 |
| Linux 窗口按钮（2026-12-02） | 用户圈出标题栏右上空区问「是否缺失」——实测确认：Electron 的 WCO（`titleBarOverlay`）在 Linux/X11 只画底色不画按钮（无 glyph 像素、点击无响应），主窗口在任何平台入口下都没有可用的最小化/最大化/关闭。**三路平台归属**（`window:get-controls` 返回 `domControls`/`reserved` 二旗 + `maximized`）：①Linux——不启用 overlay（预留条否则盖住右上角），caption 按钮由渲染进程 DOM 画进标题栏预留槽（StudioTopBar 的 `.video-window-gutter`），挂 `.dom-window-controls`；②Windows——保留原生 WCO 占右上，槽维持 156px 预留不动；③macOS（交通灯在左上）与一切浏览器（LAN desktop / dev:web，网页无法控制宿主窗口、不画假按钮）——挂 `.no-window-caption`，148px gutter `display:none`、`.titlebar` 预留归零，**header 延伸到右缘**（2026-12-02 二次收口：用户在 Mac 浏览器复查仍见空缺）。规格仿 Windows caption：按钮 46px 宽、高随标题栏（48px），符号色 `--muted`（对应 nativeShellTheme 的 symbolColor #c9c9ca/#4e5969），hover `--surface-2`/`--text`、active `--surface-3`；关闭悬停 = `--danger` 压深底白字（`color-mix(danger 78%, #000)`，Arco 词汇表内的原生 caption 深红底白字，非 Fluent 字面量）；focus-visible `--check-tint` 内描边。`.dom-window-controls` 下 gutter 由固定 148px（含 740px 断点 80px）改 auto——按钮贴窗口右缘。IPC：`window:get-controls`/`window:minimize`/`window:toggle-maximize`/`window:close` + `window:controls-state` 事件推送（最大化态切换图标 □/⧉）。CDP 实测：Electron Linux 渲染 rect（46×48 贴缘）、padding 覆盖生效、maximize 状态切换+图标联动、close 真实退出、窄视口 700px 不溢出；浏览器模式（headless chromium + dev:web）`.no-window-caption` 生效、gutter 隐藏、topbar 与「引擎就绪」延伸至 x=右缘；LAN desktop（4178）serve 的 dist 产物已含新规则。本机 magpie WM 不执行 X 窗口状态请求（`WM_STATE` 恒 Normal），最小化/最大化的视觉表现需实机点检。守卫钉 8 条变异测试全咬 | ✅ 已落地 |
| 草稿本两列底边（2026-12-02） | 用户圈出草稿本内容区说「对齐会让布局更好看」：第一行两列 `align-items:start` 各随内容高，右栏（工具+模型卡）比编辑器卡矮 106px，底边悬空挂着一块死空间，编译区被推得不齐。改为第一行 `align-items:stretch`，右栏 `.scratchpad-tools` 内部 `grid-template-rows: minmax(0,1fr) auto`——多余高度交给工具网格（三行按钮均匀长高、`align-content:stretch`），「书写模型」卡 `auto` 钉底；卡内无空洞。CDP 实测两列 top/bottom 归一到 179–656；860px 断点单列堆叠不受影响。守卫钉 2 条变异全咬 | ✅ 已落地 |
| 两列底边普查与收口（2026-12-02） | 「检查其他页面是否还有类似问题」。全站 20 屏 CDP 普查（逐屏导航、找主网格两列行的底边差；列距阈值 8px、必须报告 examined 计数——初版 ≥40px 阈值曾把草稿本 16px 缝隙全滤掉出全 OK 假阴性）。结论分三类：①**sticky 短列律屏不是缺陷**——LTX 2.5（1291px 差）、ACE-Step（422）、H3 图片（291）、Music 3（2902）、设置的短列是 `position:sticky` 滚动随行（`workspace-preview-panel`/`music3-player`/`settings-sidebar`），多点滚动轨迹验证钉住行为；不给空监视器多余高度是 feature-workspaces.css 的显式设计决定，Z-Image 差 0 是 composer 自动向上伸展对齐预览自然高。②**真缺陷两屏**——续接视频（监视器列比编辑卡矮 423px）与图片编辑（右栏矮 174px）。③LTX Ripple 14px 属光学噪声不处理；队列/媒体库/片段工坊/影片剪辑/H3 视频单列或全出血无两列行 | ⏪ 见下方「多栏底边律裁决」 |
| 多栏底边律裁决（2026-12-02，用户复核否决 stretch） | 用户复核续接视频截图后否决第一版改法：**「它是刻意被拉长的。这个播放器很不合适，还是恢复到原来的形态吧」**——把监视器列 stretch 起来、让视频区 `flex:1` 吃掉多余高度，等于把空预览拉成 786px 的巨大空框（CDP 实测拉伸版监视器 1020px vs 原生 570px）。**裁决：多栏底边对齐不得以牺牲预览容器形态为代价——预览/监视器类短列一律走 sticky 短列律**（短列随滚动钉住、容器保持原始尺寸），**只有卡片型栏位**（草稿本工具栏、编辑器卡）可分摊多余高度。落地：①续接视频 `.continue-live-monitor` 改 `position:sticky;top:16px;align-self:start`、行回 `align-items:start`，监视器回到 570px 原生尺寸，滚动钉在 top 64 随行（多点轨迹验证）；②图片编辑右栏 `.photo-edit-right` 同样改 sticky（≥901px 两列时生效），`.photo-edit-result-stage` 回到 360px 自然高（右栏 745px 原生），单列 ≤900px 不受影响。③撤销两屏所有 stretch/`max-height:none`/`height:100%` 覆盖。**教训：底边不齐是排版症状，拉长预览容器是更大的伤害；先问「这一列该有多高」，再问「怎么对齐」。** 守卫钉 6 条变异全咬（sticky 律 2 条 + 禁 stretch/禁限高覆盖 4 条） | ✅ 已落地 |
| 控件文字档统一（2026-12-02） | 用户要求「检查所有输入框和下拉框中间文字的字体、字号是否一致、是否符合 Arco 规范，不要任何豁免」。以 Arco 编译产物为准：input/select/textarea = **14px/400/1.5715**，mini 档（24px 高）12px，控件**无 16px 档**（全 bundle 0 次）。CDP 全站 18 屏 1579 行普查：49 处偏离（12px 24 处、600 字重 18 处、16px 5 处）+ 1 处高度脱档。根因两条：基线层 `font:inherit` 让 label 的 12px/600 泄入控件；旧基线 `input[type='text']` 属性选择器对裸 `<input>` 不命中。收口：`shell-and-controls.css` 基线钉 `input,textarea,select { font: 400 14px/1.5715 var(--oy-font-family) }`（`button{font:inherit}` 保留），17 文件约 60 条组件级声明清除；高度档竖 padding 重配（32 档 4px / 28 档 2px）；影片剪辑 movie-search 30px 回 28 档；H3 调试 textarea 12→14px；label 容器 `.clip-master-batch-input` 改名 `-batch-field`（名字误导守卫与语义）。注册例外仅三个：24px mini 档 12px ×2（状态栏 select、书签时间码 input）、可编辑标题 20px/600（`.continue-editor-heading input`，Arco Typography editable）。等宽提示词族（视频提示词弹窗/草稿本/H3 调试）家族保留 `ui-monospace`，字号一律 14px。终验 CDP 复扫：单行文本控件字体偏离 0、高度脱档 0。守卫（test-theme.cjs「Control-text tier」段）12 条变异全咬 | ✅ 已落地 |
| Phase 4 双主题逐屏普查·第一轮（2026-12-03） | 验收标准开始执行：20 屏 × 蓝/亮两主题 CDP 全页截图（40 张，`~/davai-redesign-shots/phase4/`）逐屏目验 + 嫌疑点 computed 实量。**方法教训：设置 JSON 是权威主题源，先写 localStorage 再 reload 会被设置加载回写覆盖——必须在 load 完成后直接覆写 `document.documentElement.dataset.theme`**。第一轮结论：36/40 屏两主题读感合规（空态、禁用 accent-soft 洗底、danger 红字、媒体帧恒暗、影片时间线紫身份族、状态 chip 彩色 Tag 惯法全部正确）；真偏离 2 处，均为「登记 ≠ 运行时」获胜层矛盾：①**ACE-Step 模型选中卡**（`.model-choice-grid label.selected`）——登记形在 visual-system.css（accent 边 + accent-soft 底），获胜层 workstation.css:116 携带旧值（64% 手写蓝边 + surface-3 灰底），亮色下明显灰；同族 Z-Image 模式卡因 original-theme/studio-system 后置层而正确。修：三层同形 accent+accent-soft。②**素材列表选中行**（`.character-project-list > div > button.active`，发型/服装/配饰/地点/角色五屏共用）——tone 软底族（45% tone 边 + 13% tone 混底）被 workspace-theme.css:106 灰色中和层（surface-3 + line-strong）全主题压死；S8 的 3px tone 内嵌条让它看似正常。修：删中和层，tone 族接管。假警报记档：「导出所选序列」「指派给角色」按钮量出 accent-soft+墨是**禁用态登记形**（空序列/未建角色），可用态同按钮为平色白字——量样本先看状态。守卫新增「Selection-state winner layers」段 5 条变异全咬 | ✅ 已落地（Phase 4 继续：剩余主题×交互态与更细扫描待后续轮次） |
| 状态单点收敛（2026-12-03） | 用户圈图指出侧栏底部状态卡与顶栏 chip 重复，定向「移植到右上、统一、给导航腾空间」，方案经 AskUserQuestion 确认（计数并入 chip）。判定：①引擎连接卡与顶栏 chip 完全重复（同数据源 `status.connected`、同文案、同去设置行为）；②「工作区 · 项目」副标题与侧栏高亮行、顶栏工作区标签、项目按钮三重冗余；③「模型就绪/不完整」实为 H3 栈状态却在全部 20 屏常驻（语义错位），唯「已索引 N 个本地文件」全局有价值。收口：删 `WorkspaceSidebar` 两张状态卡（底部只留设置按钮，导航可视高度 519→685px，+166px）；`StudioTopBar` chip 吸收计数——在线且栈齐/已连接时「● 引擎就绪 · N 个模型」，**离线与「配置模型」不带计数**（离线时本地扫描数不可信，缺模型时行动指引优先）；**连锁修复：撤销 studio-system.css ≤950px 整颗隐藏 chip 的旧规则**（此前窄宽度靠侧栏卡兜底，收敛后 chip 是唯一状态点，任何断点不得隐藏）；≤1180px 先收计数段保连接词（`.video-pipeline-state-count`）。CDP 实测：影片剪辑/H3 双视口、940px（chip 可见+计数隐藏）、660px 抽屉（只剩设置按钮）全过。守卫「Status consolidation」段 5 条断言 6 变异全咬（侧栏回流、CSS 复活、chip 整藏、计数规则丢失、离线带计数、props 回流） | ✅ 已落地 |


保留为后续审计的死样式（本步不删，涉及面更广）：`source-media-*` 整族（`source-media-modal` 已无 TSX 引用）、`.movie-steps` 四色页签（影片屏身份家族，刻意保留）。

### 验收基准主题：Arco 色彩对齐（2026-11-27）

用户确认 Phase 4 以「蓝色」与「亮色」两主题为验收基准，两主题的配色逐档对齐 Arco Design
（色值取自 Arco 编译产物 `body[arco-theme]` 变量表，非目测）：

| 本产品 token | 蓝色（Arco 暗色） | 亮色（Arco 亮色） |
| --- | --- | --- |
| `--bg` | `#17171a`（bg-1） | `#f2f3f5`（gray-2，桌面） |
| `--surface` | `#232324`（bg-2） | `#ffffff`（纸面） |
| `--surface-1..3` | `#2a2a2b` / `#2e2e30` / `#484849`（bg-3/gray-2/gray-3） | `#f7f8fa` / `#e5e6eb` / `#c9cdd4`（fill-1/gray-3/gray-4） |
| `--line` / `--line-strong` | `#2e2e30` / `#484849`（border-1/2） | `#e5e6eb` / `#c9cdd4`（border-2/3） |
| `--text` / `--muted` / `--muted-2` | `#e5e5e6` / `#c9c9ca` / `#b9b9ba`（白阶 90/75/70% 实色换算） | `#1d2129` / `#4e5969` / `#4e5969`（text-1/gray-8） |
| `--accent` | `#3c7eff`（暗色 arcoblue-6） | `#165dff`（arcoblue-6） |
| `--action-from/to` | `#3c7eff → #306fff`（6→5 号） | `#165dff → #0e42d2`（6→7 号） |
| `--info-accent` / `--check-tint` | `#689fff` / `#93beff`（7/8 号） | `#165dff` / `#165dff`（6 号） |
| 状态色 | 橙 `#ff9626` / 红 `#f76965` / 绿 `#27c346`（暗色 6 号档） | 橙 `#ff7d00` / 红 `#cb272d`（7 号）/ 绿 `#00b42a` |
| 身份/数据色 | 紫-purple-6 `#8e51da`（剪辑窗时间线）、金-gold-6 `#f9cc44`（播放头）（暗色 6 号档） | 紫purple-7 `#551db0`、金gold-7 `#cc9213`（亮色 7 号档） |

**框架中性、数据层留色（2026-11-27，用户确认方向）**：身份色只渲染在**数据对象**上，页面框架零彩色噪音。

- 主流创作工具的定式即此：DaVinci / Premiere / Final Cut 的框架全中性，颜色编码时间线素材；
  Figma / Linear / ComfyUI 同理；本产品参考站 liblib 与即梦同为单强调 + 中性底。原理：创作工具
  里内容本身是彩色的（视频/图片/封面），框架应当是安静的舞台。
- 保留：`--identity-movie`（standalone 剪辑窗时间线片段、violet marker、剪辑窗内紫家族）与
  `--playhead`（时间线播放头）。删除：`--asset-wardrobe-tone` / `--asset-hair-tone` /
  `--asset-location-tone` / `--music-accent` 四个 token（含 `--music-green` 旧字面量族）。
- 衣橱/发型/地点/配饰四个工作室与 `character-studio` 走同一条语言：`--asset-tone: var(--accent)`。
  音乐屏不再把整页 `--accent` 重指向绿色，页面洗墙删除（其他创作页本就是纯 `--bg`）；
  歌词正文从 `--accent-soft` 改回 `--text`。此规则顺带消解了音乐绿与成功绿同值、发型紫与影片紫
  同值两个张力。

**身份色族 → Arco 数据色板（2026-11-27，已被上一条 supersede）**：素材工作室的类型色曾整体
搬上 Arco 数据可视化色板（pinkpurple/purple/cyan/green/gold，暗 dark-6 / 亮 light-7）。同日用户
确认改为「框架中性、数据层留色」后，仅紫/金两个数据层档位保留，其余家族随 token 删除。
同时收编的游离色依然有效：彩虹 CTA 边框全部收成平色 accent；徽章族跟随主题 accent/状态色；
`--status-ok` / `--status-err` 解析到 `var(--success)` / `var(--danger)`，注记链接挂
`--info-accent`（此前暗色下吃 UA 默认 `#9E9EFF`）。

**2026-11-30 全量对齐（用户指令「不要任何豁免，严格参照 Arco」）**：四主题全部落刻度，豁免
体系拆除。四个提交各自独立可回退：

| 提交 | 内容 |
| --- | --- |
| 色彩全量归档（`e462c8a`） | 806 处游离色清零；新增色相守卫（`scripts/arco-palette.json` 收录 Arco 编译产物档位，逐文件扫描 CSS 字面量） |
| 编号 chip 配对（`3c501b5`） | chip = Arco Tag 彩色惯法：暗色 `rgba(color-6,20%)` + 近白墨（`--chip-ink`）、亮色 level-1 实档 + 同族深档墨；守卫新增真实合成 AA ≥ 4.5 校验——「档位上」≠「读得清」 |
| 暗房工具折回（`d3572fc`） | LTX Ripple/图片编辑撤销私有暗面板，字面全量折入主题词汇 |
| 圆角（`3416f10`） | 8px 全量归 0（Arco Card = radius-none），守卫改逐声明扫描 |
| 媒体面随主题（`f47ba3b`） | D7 豁免删除：预览/监视器/临时便签回归主题面板，`--preview-*`/`--monitor-*` 全部别名主题词汇；分离媒体窗的原生暗壳删除 |
| D15 量化（`607340b`） | 绿/黄主题落 Arco 刻度：绿 accent=green-8 `#7ee18b`（原值即在刻度上）、action=lime-7/5、info=lime-6；黄 accent=yellow-6 `#fbe94b`、action=7→6、info/强调=yellow-8；status 统一暗色 6 号档；中性梯三暗主题同值；原生外壳/移动 theme-color 共用 `#17171a`；`theme-exempt` 标记与死回退全仓清零；`--success-ink` 词汇（亮 `#006622`）；oy 基础层全别名化 |



仍在偏离 Arco 原值的档位选择（非豁免，全部是 AA 底线妥协，守卫含真实对比度校验）：

1. **蓝/亮的次级墨水不用 Arco text-3 层**——白 50% / gray-6 在抬升面上 2.7–3.2:1，过不了本产品 AA ≥4.5 底线；蓝主题提到 70% 白实色，亮主题并入 gray-8。
2. **亮色 `--danger` 用 red-7 `#cb272d`**——red-6 在软危险底上 3.25:1；其余主题把 `--danger-soft-mix` 降到 8%。
3. **亮主题完成态文字墨水 `--success-ink: #006622`**——绿 6 号在纸面上 3.3:1，取亮色绿刻度的同家族深档。

原生窗口铬（`nativeShellTheme.ts`：三个暗主题共用 Arco 暗色地面 `#17171a` / 梯面 `#232324`）、
手机伴连性能条（`MobileApp.tsx`）与主题下拉标签（`蓝色（Arco）`/`亮色（Arco）`）同步更新；
`test-theme.cjs` 的断言钉住全部基准（色相档位、配对 AA、无豁免标记、无死回退、oy 层零字面量）。

原则：**先有一屏真的用上刻度，再把刻度推广开**。反过来做（先定义全套、再逐屏替换）会重演 `--oy-space-1..5` 的下场——定义了没人用，两套体系并存。

Phase 3 的两条经验值得保留：

1. **保值迁移优先。** 已经在刻度上的值（`src/video-workspace.css` 里 106 处间距）换成变量，视觉零变化——截图逐像素比对一致。剩下 5px / 7px / 9px 这类不在刻度上的值，按组件逐个改写并当场看效果，而不是一次性全换。
2. **先删死代码再改界面。** 创作屏此前有 344 行 `LegacyCreateView` 副本无人引用，删掉之后才看清"哪些标记是活的"——试点屏的每一处改动才落在真正渲染的那份上。

每个阶段结束时，`pnpm typecheck && pnpm lint && pnpm test && pnpm build:web` 必须保持绿。
