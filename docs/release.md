# 发布桌面安装包

将 `mygo.config.ts` 的 `version` 改为目标版本（例如 `0.1.0`），合入 `main` 即会触发 GitHub Actions。版本同时用于安装包、macOS bundle 和 GitHub 标签，无需手工打标签。PR 只验证和打包，不发布。

只有 macOS 通用 DMG 和 Windows x64／ARM64 安装程序全部通过检查，CI 才会从该次构建的提交创建标签，上传三个安装包及 `SHA256SUMS`，然后公开 Release。Linux 不打包。同版本已公开时跳过打包和发布，不覆盖原文件。草稿重试必须对应同一个提交；失败时可在 Actions 重跑失败作业。

CI 当前分发 ad-hoc 签名的 macOS 包和未签名的 Windows 包。若要分发经过 Apple 公证的版本，按下文构建，并在发布流程中使用公证后的文件。

## 在 macOS 构建机签名与公证

在 macOS 构建机上安装 Go、Bun 和 Xcode 命令行工具。将 Developer ID Application 证书及私钥导入钥匙串，用 `xcrun notarytool store-credentials voicemorph` 保存 Apple 公证凭据。私钥和凭据留在钥匙串中。

从要发布的提交运行以下步骤，核对 `mygo.config.ts` 中的版本及对应的 GitHub Release 草稿。签名身份使用 `security find-identity -v -p codesigning` 显示的完整身份名。

```sh
export VOICEMORPH_SIGN_IDENTITY='Developer ID Application: YOUR NAME (TEAMID)'
export VOICEMORPH_NOTARY_PROFILE=voicemorph
bun install --frozen-lockfile
CGO_ENABLED=0 go test ./...
bun test
bun run build -platform darwin/universal
cd build/darwin-universal
codesign --verify --deep --strict VoiceMorph.app
codesign -dv --verbose=4 VoiceMorph.app
spctl --assess --type execute --verbose=2 VoiceMorph.app
xcrun stapler validate VoiceMorph.app
xcrun stapler validate voicemorph-*.dmg
hdiutil verify voicemorph-*.dmg
shasum -a 256 voicemorph-*.dmg > SHA256SUMS
```

确认 `Authority` 为预期的 Developer ID、Gatekeeper 返回 `accepted`，并进行 BlackHole 2ch 试录。如需自动分发公证包，应先配置可信签名环境并更新 CI，而不是替换已发布版本的文件。
