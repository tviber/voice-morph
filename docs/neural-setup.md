# 本机神经转换

神经模式调用外部安装的 [Seed-VC](https://github.com/Plachtaa/seed-vc) v1 语音转换入口 `inference.py`。本项目使用的上游提交为 `51383efd921027683c89e5348211d93ff12ac2a8`。应用不附带 Python、模型权重或上游代码。

## 安装

1. 克隆上游并切换到上述提交。
2. 按上游 README 为本机创建 Python 环境并安装依赖。PyTorch 的 CPU、CUDA 和 macOS 安装方式不同，需选择与设备匹配的版本。上游提供 `requirements.txt` 和 `requirements-mac.txt` 供参考。
3. 先按上游说明在该环境运行一次 `inference.py`，确认模型下载和推理可用。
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

图形界面启动的应用未必继承终端环境变量。macOS 可从终端启动应用包内的 `Contents/MacOS/VoiceMorph`。更改变量后重启应用。界面只检查路径是否存在，实际依赖和模型在首次推理时验证。

## 使用

选择源音频，切换到「神经转换」，再选择 3–30 秒清晰的目标声音参考。建议选用本人或已获授权的声音，避免背景音乐、混响和多人说话。点击开始后可取消任务。童声模式在 Go 中整段处理，取消会在处理阶段结束后生效。

当前固定使用 22.05 kHz 语音模型、30 步、CFG 0.7，不启用显式 F0 调节。输出是模型生成的单声道 WAV，采样率可能低于源文件。首次运行可能从上游配置的模型站点下载权重。实际速度和内存占用取决于设备，CPU 推理可能很慢。模型可能改变咬字，建议试听检查。

此模式主要转换音色。源语音的语速、停顿和语调通常会影响结果，平淡的朗读不会自动变成富有感染力的表演。若需要重新设计表达，可先录制更有起伏的导读，或另行研究支持风格控制的语音生成方案。

上游代码为 GPL-3.0。模型权重和依赖各有许可，商业视频使用前请分别核对。分发上游代码或权重时还需满足相应许可要求。
