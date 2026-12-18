# VoiceMorph

本地音频变声桌面应用。上传音频，选择处理方式，试听并下载 WAV。

## 处理方式

- **Children** 使用 Go DSP 的固定童声音高和音色设置。
- **神经转换** 使用本机 Seed-VC 语音模型和目标声音参考。安装方法见 [神经转换配置](docs/neural-setup.md)。

支持浏览器能够解码的音频格式，单个源文件最长 10 分钟。神经参考音频须为 3–30 秒。音频由本机处理，模型首次运行可能下载权重。

## 开发

需要 Go 1.27.3 和 Bun 1.4.5。

```sh
bun install --frozen-lockfile
bun run generate
go test ./...
bun test
bun run dev
```

网页预览可用 `bun run dev:web`，音频处理需要桌面应用。构建使用 `bun run build`。发布流程见 [docs/release.md](docs/release.md)。

离线 DSP 评测工具见 [docs/evaluation.md](docs/evaluation.md)。历史神经试听记录见 [docs/neural-vc-evaluation.md](docs/neural-vc-evaluation.md)。其中旧预设及实时监听界面已移除。

## 许可

本项目许可见 [LICENSE](LICENSE)。外部神经模型及其依赖需另行核对许可。
