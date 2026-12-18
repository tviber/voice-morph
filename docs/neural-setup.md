# 本机神经转换

神经模式调用外部安装的 [Seed-VC](https://github.com/Plachtaa/seed-vc) 的语音转换入口。仅换音色用 v1（`inference.py`），「同时调整口音」用 v2（`inference_v2.py`）。本项目使用的上游提交为 `51383efd921027683c89e5348211d93ff12ac2a8`。应用不附带 Python、模型权重或上游代码。

## 安装

1. 克隆上游并切换到上述提交。
2. 按上游 README 为本机创建 Python 环境并安装依赖。PyTorch 的 CPU、CUDA 和 macOS 安装方式不同，需选择与设备匹配的版本。上游提供 `requirements.txt` 和 `requirements-mac.txt` 供参考。
3. 先按上游说明在该环境运行一次 `inference.py`，确认模型下载和推理可用。要调口音，另运行一次 `python inference_v2.py --source 原音.wav --target 参考.wav --output ./output --convert-style true`，换成你的文件路径，预先下载 v2 所需权重。
4. 使用下列环境变量启动 VoiceMorph。路径须指向实际的上游目录和 Python 可执行文件。

macOS / Linux

```sh
export VOICEMORPH_SEED_VC_DIR="$HOME/seed-vc"
export VOICEMORPH_SEED_VC_PYTHON="$HOME/seed-vc/.venv/bin/python"
# 从同一终端启动 VoiceMorph 可执行文件
```

Windows PowerShell

```powershell
$env:VOICEMORPH_SEED_VC_DIR = 'C:\\seed-vc'
$env:VOICEMORPH_SEED_VC_PYTHON = 'C:\\seed-vc\\.venv\\Scripts\\python.exe'
# 从同一终端启动 VoiceMorph.exe
```

图形界面启动的应用未必继承终端环境变量。macOS 可从终端启动应用包内的 `Contents/MacOS/VoiceMorph`。更改变量后重启应用。路径存在不代表模型已安装。请先完成上方第 3 步。

## 使用

选择源音频，切换到「神经转换」，再选择 3–25 秒清晰的目标声音参考。建议选用本人或已获授权的声音，避免背景音乐、混响和多人说话。可先点「试听前 12 秒」，确认音色后再点「处理整段」。处理时可取消；童声会在当前计算结束后退出。

默认只换音色。勾选「同时调整口音」后，建议先听 12 秒，确认发音、停顿和重音再处理整段。该模式对齐总时长，并在能匹配清晰停顿时对齐分句；局部咬字、重音和情绪仍可能改变。输出是模型生成的单声道 WAV，采样率可能低于源文件。VoiceMorph 会以 Hugging Face 离线模式调用已缓存的模型；缺少权重时，请在外部环境先运行一次 Seed-VC。此设置不会隔离外部 Python 脚本的网络。实际速度和内存占用取决于设备，CPU 推理可能很慢。模型可能改变咬字，建议试听检查。

上游代码为 GPL-3.0。模型权重和依赖各有许可，商业视频使用前请分别核对。分发上游代码或权重时还需满足相应许可要求。
