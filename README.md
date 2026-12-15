# VoiceMorph 变声工坊

一款专注于实时监听和音频文件变声的桌面软件 —— Go DSP 引擎 + Web 前端 + MyGo 桌面壳。

![tech](https://img.shields.io/badge/stack-Go%201.27%20%C2%B7%20MyGo%20%C2%B7%20Bun%2FVite%20%C2%B7%20WebAudio-d97757)

## 在 OBS、screenframes、会议软件里使用变声麦克风

1. 在 macOS 13 或更新版本上安装 [BlackHole 2ch](https://existential.audio/blackhole/)。安装后重新打开 VoiceMorph 和录制软件。
2. 在 macOS「声音 → 输入」选择实体麦克风。打开 VoiceMorph，在「信号 → 输出到」选择 **BlackHole 2ch**，选好预设后点击「开始监听」。
3. 在 OBS 添加「音频输入采集」，或在 screenframes、会议软件的麦克风设置中选择 **BlackHole 2ch**。关闭录制软件里的其他麦克风轨，以免同时录入原声。先试录一句并回放检查。

VoiceMorph 单独向虚拟设备写入处理后的双声道音频，系统输出仍可用耳机播放其他声音。要在本机试听，停止监听后将输出改为耳机。BlackHole 由用户从官方渠道单独安装。

录课可以从 **温暖讲堂**（长课）、**清晰演示**（操作解说）、**沉稳旁白**（后期讲解）或 **轻松对谈**（问答）开始。这四套预设跟随说话人的音域，轻调音高、共振峰和均衡。熟悉你的人仍可能通过口音、语调或用词认出你。

## 用同一句话比较两套参数

1. 停止监听，选一套预设，把 **30 秒以内**的录音拖进「文件变声」。第一次生成的版本是 A。
2. 调整参数或改选预设，点「用当前参数生成 B」。播放时切换原声、A 和 B，会从同一位置继续听。再次生成只替换 B。
3. 如果 B 更好，点「用 B 替换 A」。旧 A 会被丢弃，B 的声音和参数一起成为新 A。接下来生成的 B 仍从原声处理，不会叠加变声。
4. 选中喜欢的版本，点「应用 A 的参数」或「应用 B 的参数」，可将音高、语音模式和两级 EQ 等设置带回监听。下载的是所选版本的 48 kHz 单声道 WAV。

「试听时匹配音量」默认开启，按整段 RMS 降低较响版本的音量，不放大任何版本，也不改变下载或监听。低于 −55 dBFS 的版本不作参照，最多衰减 12 dB，避免近乎无声的片段让其他版本也听不清。音量差距很大时，匹配后仍可能有差异。

原声指转换为 48 kHz 单声道后的输入。换文件、清除或退出会丢弃本次对比，不会保存录音或上传。超过 30 秒的文件仍可单次变声和下载。处理期间点「清除结果」不会中止已启动的引擎任务。结果会被丢弃，任务结束后才能重新处理或开始监听。

## 下载和许可

[GitHub Releases](https://github.com/tviber/voice-morph/releases) 提供 macOS 通用 DMG、Windows 安装程序，以及 Linux 的 DEB、RPM 和 tar.gz。Windows 和 Linux 均支持 x64 与 ARM64。每个版本附带 `SHA256SUMS`。当前自动构建的 macOS 包使用 ad-hoc 签名，Windows 包未签名。源码可查阅和自用修改，允许使用软件制作收费课程和商业视频；再分发软件、转售或托管服务需要书面授权。完整条款见 [LICENSE](LICENSE)。

Linux 桌面版升级到 MyGo 1.0 后需要 **GTK ≥ 4.14 和 WebKitGTK 6.0**，只有 GTK 3 或 WebKitGTK 4.1 的系统无法启动。建议用系统包管理器安装 DEB 或 RPM，让它一并安装依赖。如果选用 tar.gz，请先安装运行库：Ubuntu 24.04 / Debian 13 上为 `libgtk-4-1`、`libwebkitgtk-6.0-4`；Fedora 上为 `gtk4`、`webkitgtk6.0`。

## MorphVOX Pro 的调参模型（分析）

MorphVOX Pro 的核心是 Tweak Panel 上的三个参数 + 两段 EQ：

| 参数 | 官方语义 | 范围 | 本质 |
|------|----------|------|------|
| **Pitch Shift** | 基频（f0）平移，决定"说话调门高低" | −1.0 … +1.0（≈±1 个八度） | 基频变换 |
| **Timbre Shift** | "harmonic quality"（谐波整体质感），声带长短/共振峰位置 | ≈ −0.3（巨人）… +0.4（小孩） | 共振峰偏移，独立于基频 |
| **Timbre Strength** | 上述音色变换的作用强度 | 0–100% | 干湿比 |
| **10-band EQ** | 全局双十段均衡，可选作用于原始信号（pre）或输出信号（post） | ±12 dB | RBJ 峰值双二阶级联 |

官方预设的数值印证了这个拆分：`低沉 (-0.5, 0, 100%)` 只降调门；`巨人 (-0.5, -0.3, 100%)` 降调门**且**下移共振峰；`小孩 (+0.8, +0.4, 100%)` 两者同时抬升。**Pitch 改变"调"，Timbre 改变"嗓子的体格"** —— 两者正交，这就是 MorphVOX 声音塑造的全部秘密。

## 语音模式（speech path）

MorphVOX 的重采样 + WSOLA 路径把整段音频一起变速：辅音、呼吸和停顿会被同样升降调，听感偏"乐器"。新增的**语音模式**只对有声段做音高变换：

```
输入 ──> PitchTracker(YIN) ──> 浊音帧 → 1:1 TD-PSOLA ──> 谱包络
                                (清音/气声原样透传)      非均匀声道扭曲 ──> 输出
```

- **PitchTracker**（`engine/pitch.go`）：YIN 式估计器，搜索 60–600 Hz，缓冲区分配后复用。语音音高路径使用 32 ms 分析帧，浊音段使用前帧音高提示与滞回阈值，减少气声、声带低频振动时的跟踪中断。
- **TD-PSOLA**（`engine/speech_pitch.go`）：固定 hop 网格上按 `logF0_out = center + pitch·ln2 + pitchRange·(logF0 − mu)` 映射音高，`pitchRange` 在 ±4 半音内保持线性、极端偏差软限制在 ±8 半音；`mu` 是源音高的滑动中位数，`center` 默认跟随它，也可由 `targetF0` 指定。强降调（目标 < 一半音高）时 grain 窗宽增至 0.6·目标周期并保留 0.4 窗底（窗尾环绕读取原脉冲主体并按能量归一），保证 overlap-add 无零覆盖空洞，同时保留目标周期脉冲作为低音高提示。音高阶段对清音保留干声，共振峰阶段仍会对清音做较弱的包络调整。
- **谱包络非均匀扭曲**（`engine/formant_shape.go`）：在 `Timbre` 的全局缩放之上叠加 `FormantShape`（−1 厚实 → +1 明亮），通过分段 log 频率映射对 F1/F2 区域施加不同修正。这是声道形状的近似，尚未通过真实儿童目标语音验证。

参数：`speech` 开关、`pitchRange`（0–1.5，1 保持语调）、`targetF0`（70–500 Hz 目标音高中心，0 = 跟随输入；设置后仍叠加 `pitch`）、`formantShape`（−1..1）。两个新增预设 `natural-woman` / `natural-child` 走语音路径并标记为 **experimental**（UI 显示"实验"徽标），待跨说话人盲听验证后转正；旧的 `woman`/`child` 仍走原路径。前端顶部的“语音模式”开关控制三个对应滑杆是否可用。预设名称表示目标，不保证转换后的听感自然；本次试听仍发现部分 DSP 样本存在电音和机械音，相关结论见下文实验记录。

## 离线评测 `voice-eval`

`cmd/voice-eval` 是纯 Go 的离线评测器：把一段 WAV 跑过任意预设或自定义参数，渲染 WAV、产出 JSON 报告（RMS/峰值/浊音率/各分位 F0）、可选生成盲听页或 CSV，并可与外部参考（如 Praat 目标音）对比。不依赖 Python 或网络。评测指标直接复用生产 `engine.PitchTracker`，所以报告与监听路径看到的是同一套音高估计。

```bash
go build ./cmd/voice-eval
./voice-eval -in testdata/cmu-arctic-slt-a0003.wav -preset all -report out/report.json -blind out/index.html
./voice-eval -list-presets            # 列出预设 ID
```

`testdata/` 附带两条 CMU Arctic 真实语音（`aew` 男声、`slt` 女声；许可见 `cmu_arctic_COPYING.txt`，来源与署名见 `testdata/README.md`）。评测脚本与指标定义见 `docs/evaluation.md`；仓库外还做过一次 DSP 与 Seed-VC 神经转换的盲听对比，结论见 `docs/neural-vc-evaluation.md`。

## 实现方式

```
mic/WebAudio ──┐
               ├─ pre-EQ ── 重采样(1/r) ── WSOLA(α=1/r) ── 共振峰偏移 ── post-EQ ── 增益/软限幅 ──> 输出
audio file ────┤        └────── Pitch = resample+WSOLA 复合 ──────┘   └── Timbre = 倒谱谱包络扭曲 ──┘
               └─ 语音模式 ── PitchTracker ── TD-PSOLA(浊音) ── 非均匀谱包络扭曲 ──> 同上后级
```

- **Pitch**：正向重采样把"声带+声道"一起变速（基频和共振峰同倍率缩放），WSOLA 时域分析-合成恢复时长，净效果即音高平移。
- **Timbre**：对每帧做同态解卷积 —— Hann 加窗 → FFT → `log|X|` → 倒谱低通（lifter ≈ 2ms）→ 谱包络 → 按 `2^timbre` 做频率轴扭曲 → 把包络差异乘回原谱。Strength 控制扭曲量插值。
- **EQ**：10 段 RBJ peaking biquad，带中心和 MorphVOX 相同的 31.25/62.5/…/16k。
- 全部纯 Go 实现（自写 radix-2 FFT、窗函数 sinc 重采样、NCC 匹配的 WSOLA、倒谱分析），零 cgo，48 kHz 单声道，引擎延迟 ≈ 107 ms。

## 目录

```
main.go            Morpher 服务（IPC 绑定）+ 窗口入口
engine/            DSP 引擎：engine / eq / fft / formant / formant_shape /
                   pitch / presets / resample / speech_chain / speech_pitch /
                   wav / wsola
cmd/voice-eval/    离线评测 CLI：渲染 WAV + JSON 报告 + 盲听页
evaluation/        评测指标与报告生成（与引擎同一 PitchTracker）
testdata/          两条 CMU Arctic 真实语音（含许可证与来源说明）
docs/              evaluation.md 与神经变声对比实验记录
src/               前端（Vite + TS）：main.ts UI 逻辑、bridge.ts IPC/mock、style.css
public/worklet.js  AudioWorklet：采集 2048 采样块 ↔ 播放回写
index.html         实时变声与音频文件变声界面
mygo.config.ts     macOS 打包配置（universal = intel + Apple Silicon）
```

## 构建 macOS 版（Intel + M 芯片通用包）

前置：Go ≥ 1.27.3、Bun。MyGo 使用 1.0.0-beta.13。Go 库和 CLI（`go tool mygo`）共用 `go.mod` 的版本，升级时同步更新 `package.json` 中的 `mygo-runtime`。在 Mac 上：

```bash
bun install --frozen-lockfile
bun run generate                   # 生成 src/mygo.ts、src/locales.ts 和 Go 语言目录
bun run build:web                  # 前端 → dist/
bun run build -platform darwin/universal
# 产物：build/ 下的 macOS 应用与安装包（universal 合并 arm64 和 amd64）
```

本地包默认使用 ad-hoc 签名。对外发布时按 [签名及发布步骤](docs/release.md) 使用 Developer ID 并经 Apple 公证。

## 开发

```bash
bun run dev:web                 # vite dev server，浏览器打开即看 UI（mock 引擎）
bun run typecheck               # tsc
CGO_ENABLED=0 go test ./...     # 引擎 + 评测单测（音高/PSOLA/共振峰/EQ/WAV/指标）
go tool mygo vet .
bun test                        # 前端流式队列 / monitor 生命周期测试
```

浏览器预览模式下实时监听降级为 mock（音频原样返回），文件变声需要桌面版。桌面版使用 Web Audio 解码音频输入并输出 48 kHz WAV。界面支持简体中文和英文，语言目录位于 `locales/`，MyGo 负责在桌面版保存语言选择。

## 预留但暂未实现

- 降噪门、Voice Doctor 向导、回声/键盘音效
