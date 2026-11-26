import type { View } from '../types'
import type { MusicEngine } from './workspaceCatalog'

export type WorkspaceTipContent = { title: string; description: string; tips: Array<[string, string]> }

export const workspaceTips: Record<View, WorkspaceTipContent> = {
  continue: { title: '续接视频', description: '在已完成的片段之后，一次续写一个节拍。', tips: [['来源', '选择一个已完成的 H3 渲染结果，或导入一段视频。'], ['运动上下文', '保存过兼容的 H3 AV latent 时，其尾部的运动与音频可以引导下一个节拍。'], ['脚本', '只写接下来发生的变化；前一个已完成的节拍会成为新的来源。']] },
  scratchpad: { title: '草稿本', description: '用本地工具撰写、打磨、编译提示词，并转送到目标工作区。', tips: [['标签', '输入 ## 自动补全 H3 结构段落，或在编辑器中右键插入、跳转到标签。'], ['本地自动补全', '输入时稍作停顿，即可向选定的 Ollama 或 LM Studio 模型请求一小段续写，按 Tab 采纳。'], ['编译器', '选择目标工作区即可查看提示词编译后的确切形态，确认无误再送入正式工作区。'], ['隐私', '草稿保存在本地浏览器存储中；本地模型工具只使用你配置的本地服务。']] },
  movie: { title: '影片剪辑', description: '在本地影片项目中组装生成与导入的素材。', tips: [['素材', '在素材池中搜索或筛选，点击片段即可追加，或选择插入到播放头位置。'], ['编辑', '选中片段可修剪、拆分、复制，或打开片段工坊。锁定的轨道会保护其中的片段不被修改。'], ['续接镜头', '在「续接此镜头」中选择来源帧与目标，把它送往 H3 参考图、H3 I2V、H3 首帧/尾帧或 LTX。'], ['导出', '导出主序列会按顺序拼接主视频的修剪段，不会合成叠加层、空隙、变换或独立音轨。']] },
  create: { title: 'H3 视频', description: '用文字、参考图或首帧/尾帧构建一个镜头。', tips: [['参考图', '用一张图片确立清晰的形象，或用多张编号图片对应角色、服装与地点。把每个人的参考图放在一起，并说明它们与镜头的对应关系。'], ['运动', '用平实的语言描述肢体动作与运镜。想要细腻可信的运动时选择「自然运动」；只想要环境声时选择「无对白」。'], ['生成图片', 'Ref2VA 静帧适合作为干净的开场帧。画面中出现人物时会自动应用视线引导，完成的静帧可直接发送到 LTX 2.5。'], ['画质', '原生画质是最稳妥的对比基准；Turbo 更快；实验性采样与帧放大可能引入不稳定。']] },
  ltx25: { title: 'LTX 2.5', description: '用原生 LTX 视频与音频让文字或首帧动起来。', tips: [['图片模式', '首帧是画面视觉的基准。提示词从期望的运动写起，再让运镜保持克制而连贯。'], ['身份', '当静帧从图片生成工作区传送过来时，会自动插入一条保留身份特征的起始提示词。渲染前请先检查并修改。'], ['画质预设', '画质使用官方的两阶段 8 + 3 工作流；Turbo 使用蒸馏的单阶段调度，预览更快。'], ['音频', 'LTX 会生成与画面同步的音频。保持「无对白」开启，可以得到不含对白、旁白、演唱、字幕与口型的自然环境声。']] },
  ltxripple: { title: 'LTX Ripple', description: '把编辑过的首帧沿现有片段的运动延续下去。', tips: [['来源', '选择至少 49 帧长的片段。Ripple 以 24 fps 读取它，只处理其中一小段。'], ['首帧', '使用源视频开场帧的编辑版本，以保留构图与主体位置。'], ['强度', '从 1.35 开始。编辑效果变弱就调高；无关细节发生改变就调低。'], ['提示词', '默认提示词会保留源视频的运动、节奏、机位与未修改的内容。需要时补充一句对预期画面修改的简短描述。']] },
  photoedit: { title: '图片编辑', description: '用一句文字指令修改源图片，再把结果发往 Ripple。', tips: [['来源', '选择一张本地图片，或使用从 Ripple 提取的首帧。'], ['指令', '描述要改变什么，并写明需要保留的构图、身份、姿态与背景细节。'], ['渲染模式', 'Turbo 使用已安装的 FireRed 8-step Lightning LoRA；画质模式则不带该 LoRA 运行 40 步。'], ['返回 Ripple', '检查编辑结果，然后选择「用作 Ripple 替换帧」。Ripple 会保留你的视频来源与渲染设置。'], ['环境准备', '在 ComfyUI 中安装 FireRed transformer 与 Qwen 2.5 VL 7B 编码器，然后在设置中刷新引擎。']] },
  music: { title: 'ACE-Step', description: '为项目在本地创作配乐或背景音。', tips: [['标签', '描述流派、速度、配器、情绪与结构。简短具体的标签通常更容易控制结果。'], ['时长', '让音乐长度匹配预期的剪辑，然后在片段编辑器中修剪或拼接片段。'], ['迭代', '每次只改一两个标签，才能分辨是哪个方向带来了改善。']] },
  zimage: { title: 'Z-Image', description: '生成高分辨率静帧，用作参考图或开场帧。', tips: [['提示词', '描述主体、表情、构图、镜头、光线、环境与质感。图片提示词只聚焦静态画面，不要描述运动或声音。'], ['眼睛', '画人物时建议在提示词里写「eyes naturally open, relaxed eyelids, clear irises and pupils, believable attentive gaze」，避免「wide-eyed」，以免出现不自然的瞪视。'], ['模型选择', 'Turbo 出图快，适合反复尝试；原版 Z-Image 步数更多、提示词控制更强，适合最终静帧。'], ['下一步', '用 MiniMax I2V 做成 H3 动画，或用「发送到 LTX 2.5」得到保留身份特征的 LTX 起始提示词。']] },
  h3image: { title: 'H3 图片', description: '用 MiniMax H3-Image 生成中文排版精准的静帧。', tips: [['模型来源', '应用按已装权重自动选择：官方 H3-Image 专用模型优先（更快、可直出 4K）；只有视频权重时回退「视频同款」，手动切换在「模型组件 · 高级」里。'], ['提示词', '描述主体、环境、构图、镜头、光线、色彩，以及需要渲染的中文文字；不要描述运动、声音或多个镜头。'], ['蒸馏模型', '两条路线都无 CFG、不使用反向提示词，步数由官方配方固定：专用模型 6 步、视频同款 8 步，无需调整。'], ['画质取舍', '「视频同款」经视频 VAE 解码单帧，画面可能偏软；要最佳画质与 4K，请在高级选项切换到专用模型。'], ['下一步', '用「发送到 MiniMax I2V」把它作为 H3 起始帧，或用「发送到 LTX 2.5」得到保留身份特征的 LTX 起始提示词。']] },
  referenceprep: { title: '参考图准备', description: '从来源参考图生成本地抠图与可编辑蒙版。', tips: [['正确使用原图', '构图、光线与风格以原图为准；角色、服装或道具的身份一致性用 BiRefNet 抠图。'], ['检查边缘', '在生成中使用抠图前，先检查头发、透明材质与细小物体边缘。灰度蒙版会随抠图一起保存，便于修整。'], ['环境准备', '此工作区使用 ComfyUI 原生背景移除节点，以及 models/background_removal 中的 birefnet.safetensors。']] },
  characters: { title: '角色', description: '建立经过确认、可跨镜头复用的角色形象。', tips: [['主图', '选择一张表情自然、光线良好、完整露出面部的图片，它将成为视觉形象的锚点。'], ['参考图', '只在能补充说明发型、服装、配饰或辨识特征时，才添加针对性细节图。'], ['多角度巡检', '在角色进入影片前，用形象巡检核对面部结构、身体比例、服装与侧面连贯性。']] },
  hair: { title: '发型', description: '保存可重复使用的发型，保证角色连贯性。', tips: [['描述发型', '写明长度、形状、质地、分缝、刘海、蓬松度与造型效果。'], ['参考图', '使用发际线与轮廓清晰可见的图片，避免杂乱背景。'], ['复用', '确认过的发型可挂到角色上，带入之后的参考图渲染。']] },
  wardrobes: { title: '服装', description: '创建服装参考图，同时不丢失材质与版型细节。', tips: [['描述材质', '写明面料、织法、光泽、厚薄、闭合方式、颜色与层次。'], ['写具体', '具体描述衣物的合身程度与动态，而不是堆砌宽泛的时尚形容词。'], ['连贯性', '同一套衣服需要跨镜头保持一致时，把确认过的服装参考图挂到角色上。']] },
  accessories: { title: '配饰', description: '创建可复用的道具与可穿戴细节。', tips: [['外形轮廓', '描述物件的形状、大小、材质、表面处理与独特标记。'], ['佩戴位置', '写明它佩戴或持握的确切位置，让后续镜头保持一致。'], ['参考图', '使用光线良好、画面简洁、完整展示物件的视图。']] },
  locations: { title: '地点', description: '创建可辨识的环境与可复用的空间参考。', tips: [['主图', '选择开阔、不杂乱的视图，展现主要地形与标志物。'], ['巡检', 'LTX 漫游巡检用于揭示相互连通的区域与稳定的空间关系。'], ['仅自然元素', '当地点应只含地形、植被、水面或岩体而没有人工建筑时启用。']] },
  queue: { title: '队列', description: '监视本地 ComfyUI 引擎上运行的任务。', tips: [['进度', '运行时长与采样器指示可以显示任务是在等待、渲染中还是接近完成。'], ['取消', '停止排队中或运行中的任务可避免继续消耗；已完成的输出仍然可用。'], ['错误', '打开任务详情，检查 ComfyUI 连接状态或缺失模型/节点的提示，然后再重试。']] },
  library: { title: '媒体库', description: '回看完成的图片与视频，不改动原始文件。', tips: [['预览', '用「预览」在灯箱中打开任意静帧或片段。按 Esc 键、点击「关闭」或面板外区域即可退出。'], ['帧', '帧书签可以从视频中提取可复用的帧，并把其中一帧作为起始帧发送到 LTX 2.5。'], ['影片剪辑', '打开影片剪辑可非破坏性地摆放、修剪与拼接副本；源渲染成果不受影响。']] },
  clipmaster: { title: '片段工坊', description: '选择一段视频，进行精确选帧、抽帧与独立的修剪导出。', tips: [['选择片段', '在这里选择任意完成的视频渲染，或选择本地视频。既有的片段编辑器保持独立、不受影响。'], ['精确选帧', '用帧控制设置包含首尾的起始帧与结束帧编号。进度条与播放器始终与该帧号同步。'], ['抽取帧', '将起始帧、结束帧、当前帧或多选帧保存到 ComfyUI 输出文件夹内以源片段名命名的 ClipMaster 子文件夹中。'], ['导出', '修剪后的视频使用递增的版本化文件名，保存到配置的 ComfyUI 输出文件夹中，不会覆盖先前的导出。']] },
  settings: { title: '设置', description: '把工作室连接到本地引擎，并配置默认选项。', tips: [['连接', '让 ComfyUI 保持在配置的本地地址上运行，然后点击「测试连接」刷新状态。'], ['模型', '添加文件后重新扫描。应用原地索引模型文件夹，不会移动或复制它们。'], ['默认值', '生成默认值作用于主创作工作区；LTX 与 Z-Image 保留各自的工作区设置。'], ['本地助手', '配置后可让 Ollama 或 LM Studio 在本地打磨提示词；提示词不会发送到云服务。']] },
}

const music3Tips: WorkspaceTipContent = { title: 'Music 3', description: '使用 MiniMax Music 3 生成歌曲。', tips: [['提示词', '描述想要的风格、情绪与配器；越具体，结果越可控。'], ['迭代', '每次只改一个方向，才能分辨是哪一处带来了改善。'], ['下一步', '生成的音频可以和片段工坊里的片段一起修剪后导出。']] }

/**
 * The tips for the workspace you are actually in. The two music workspaces
 * share one view, so the engine decides which page is shown.
 */
export function workspaceTipsFor(view: View, engine: MusicEngine = 'acestep'): WorkspaceTipContent {
  return view === 'music' && engine === 'music3' ? music3Tips : workspaceTips[view]
}

export const setupGuide: Array<[string, string]> = [
  ['1. 核心引擎与文件夹', '安装较新的本地 ComfyUI，并让它在设置中显示的地址上持续运行（默认 http://127.0.0.1:8188）。在「设置 → 模型位置」中，把 diffusion_models、text_encoders、vae、loras、vae_approx 与 clip_vision 指向你的 ComfyUI 模型文件夹，然后选择输出文件夹并点击「测试连接 / 重新扫描」。'],
  ['2. MiniMax H3 视频', '创作工作区必需：models/diffusion_models/minimax_h3_fl2va_pruned_int8_convrot.safetensors 与 minimax_h3_ref2va_pruned_int8_convrot.safetensors；models/text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors；models/vae/minimax_h3_video_vae_int8_convrot.safetensors（fp16 副本也可用）与 minimax_h3_audio_vae_fp32.safetensors。应用要求使用暴露 MiniMax H3 核心节点的较新 ComfyUI。'],
  ['3. H3 Turbo 与动态预览', 'Turbo 额外需要 models/loras/minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors 与 minimax_h3_ref2v_turbo_8step_v1.0_768p_comfyui_bf16.safetensors。旧款 Ref2V 4 步 LoRA 为可选：上游已撤回 4 步适配器，因此只有实际安装了 4 步 Turbo LoRA 时才会提供 Turbo 4。高画质文本编码器选项额外需要 qwen3vl_32b_minimax_h3_int8_convrot.safetensors。H3 动态预览为可选功能，需要兼容的 MiniMax H3 Preview Override 节点，以及该节点配套、面向 24 通道 latent 的 taeh3_decoder.safetensors，放在 models/vae_approx 中。若出现 decoder.22 输出形状 3 与 12 不符的警告，说明安装了同名的另一种 TAE；请替换为当前启用的 H3 Preview Override 节点附带的解码器。'],
  ['4. 原生 LTX 2.5', 'LTX 工作区必需：models/diffusion_models/ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors（也会检测 NVFP4/distilled 变体）；models/text_encoders/gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot.safetensors；models/vae/ltx-2.5-video-vae-bf16.safetensors 与 ltx-2.5-audio-vae-bf16.safetensors；以及 models/latent_upscale_models/ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors。'],
  ['5. LTX 节点门禁与采样预览', '当前的 ComfyUI 必须暴露 LTXVConditioning、LTXVEmptyLatentAudio、EmptyLTXVLatentVideo、LTXVDualCFGGuider、LTXVSeparateAVLatent、LTXVConcatAVLatent、LTXVLatentUpsampler、LTXVAudioVAEDecode、ManualSigmas、VAEDecodeTiled、CLIPTextEncode、KSamplerSelect 与 SamplerCustomAdvanced。采样阶段的 LTX 预览为可选功能，需要提供 LTX2SamplingPreviewOverride 的 ComfyUI-KJNodes。安装后重启 ComfyUI 并刷新本地引擎。'],
  ['6. LTX 与 MiniMax 2× 放大', 'LTX 潜空间 2× 后处理还需要 VAEEncodeTiled、LatentUpscaleModelLoader、LTXVLatentUpsampler、VAEDecodeTiled、ImageFromBatch、RepeatImageBatch 与 ImageBatch。RTX/CUDA 帧放大选项需要任一兼容的 UpscaleModelLoader 模型；该功能为可选，且可能引入闪烁。'],
  ['7. Z-Image 静帧', 'Z-Image Turbo 需要安装 models/diffusion_models/z_image_turbo_bf16.safetensors、models/text_encoders/qwen_3_4b.safetensors 与 models/vae/ae.safetensors。原版 Z-Image 另需 models/diffusion_models/z_image_bf16.safetensors。两种变体都使用当前的 ComfyUI 核心节点，包括 ModelSamplingAuraFlow、EmptySD3LatentImage 与 KSampler。'],
  ['8. H3-Image 图片模型', '「专用模型」档需要 models/diffusion_models/minimax_h3_image_pruned_int8_convrot.safetensors 与 models/vae/minimax_h3_image_vae_fp16.safetensors，文本编码器与 H3 视频共用（models/text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors），并且需要 ComfyUI 0.45 及以上提供的 MiniMaxH3ImageConditioning 节点。「视频同款」档零新增下载：它复用 models/diffusion_models/minimax_h3_fl2va_pruned_int8_convrot.safetensors、models/vae/minimax_h3_video_vae_fp16.safetensors 与 models/loras/minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors。'],
  ['9. ACE-Step 1.5 音乐', '安装 models/diffusion_models/ 下的 acestep_v1.5_xl_sft_bf16.safetensors（指令微调，50 步 / CFG 7）、acestep_v1.5_xl_turbo_bf16.safetensors（蒸馏加速，8 步 / 无 CFG）和/或 acestep_v1.5_xl_base_bf16.safetensors（基础模型，50 步 / CFG 6）；models/vae/ace_1.5_vae.safetensors；以及 models/text_encoders/qwen_0.6b_ace15.safetensors 加 qwen_4b_ace15.safetensors。当前的 ComfyUI 必须暴露 DualCLIPLoader、TextEncodeAceStepAudio1.5、EmptyAceStep1.5LatentAudio、ConditioningZeroOut、ModelSamplingAuraFlow、KSampler、VAEDecodeAudio 与 SaveAudioAdvanced。'],
  ['10. 本地提示词与视觉辅助', '可选：在本地运行 Ollama（默认 http://127.0.0.1:11434）或 LM Studio，并在设置中选择一个已加载的模型。任何本地文本模型都可以打磨提示词；把生成的静帧交给 LTX 前的视觉核对需要具备视觉能力的模型，例如 LLaVA，或你所用服务支持的其他多模态模型。视觉检查不可用时，应用会安全回退。'],
  ['11. 剪辑、输出与恢复', '安装 FFmpeg，并在设置中指定其可执行文件或所在文件夹，用于修剪、抽帧、书签与时间线导出。输出与输入媒体请放在有写入权限的本地磁盘上。添加模型或自定义节点后：重启 ComfyUI，点击「本地引擎 / 测试连接」，再「重新扫描模型」。工作区的就绪提示会指出缺失的节点族或模型组件。'],
]
