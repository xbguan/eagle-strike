# Eagle Strike 项目规约

## 维护范围

- 当前开发入口是 `macos/`。保留 `html/` 作为历史基准，只有明确要求维护旧版时才改动。不得引入 Mac 运行时对浏览器、HTML 目录或本机开发路径的依赖。
- 目标平台为 macOS 桌面横屏。用中文写说明，代码标识符与注释使用英文。沿用相邻模块的风格，JavaScript 使用两空格缩进、无分号。
- 改动聚焦当前需求。改变解锁条件、难度、升级经济或存档格式时，在变更说明中列出影响范围和验证依据。保护现有飞行员数据，测试使用隔离进度。

## 源文件和生成文件

| 范围 | 修改入口 | 生成与校验 |
| --- | --- | --- |
| 战役、武器、敌人和机库 | `macos/Tools/nativeRules/` 与 `macos/Tools/rules.mjs` | 在 `macos/` 运行 `node Tools/bundle.mjs`，同步提交 `Assets/Resources/FlightRules.txt` |
| Unity 界面、渲染和交互 | `macos/Assets/` | 保持资源与对应的 `.meta` 成对提交，移动时保留 GUID |
| 配乐与音效 | `Tools/nativeRules/arrangements.mjs`、`soundtrack.mjs`、`Tools/audio/` 与 `Assets/Audio/`，均相对 `macos/` | 改乐谱或采样后运行 `node Tools/audio/bank.mjs` 和 `bash Tools/audio/verify.sh`，核对规则包和音库 |
| 战役回放 | `macos/Tools/verification/replays.json` | 常规验收只用 `node Tools/verification/replay.mjs --verify`。重录时单独说明规则变化、旧基线失败原因和新预期 |

直接从源文件生成规则和音库。不要手工修补压缩脚本或二进制。修改依赖时同步提交锁文件，常规安装使用 `npm ci`。本地测试服务仅绑定 `127.0.0.1`。

## 验收

从 `macos/` 运行与改动相关的检查，记录测试环境和结果。

- 规则变更运行 `node --test Tools/verification/*.test.mjs`、`node Tools/verification/parity.mjs`、`node Tools/verification/replay.mjs --verify`。弹道或移动变更再检查 `stream.mjs` 或 `movement.mjs`。
- UI 与特效在原生应用检查出击、机库、战役航线、战斗与结算中受影响的画面。关注落点、炮台朝向、首领部件、地表破坏和水面反馈。
- 音频变更试听航段、首领切换和胜负收尾，确认关闭音乐后仍可听到战斗提示。
- 性能目标为原生 1920×1080、稳定 55 FPS。重点实测第 14、21、22 关，记录机型、画质、帧时间、长帧和分辨率变化，检查鼠标响应与地面滚动。加速回放只能证明逻辑结果。
- 具体命令见 [Mac 指南](macos/README.adoc)。区分实际执行、模拟验证与尚未覆盖的项目。

## 提交与发布

- 一个提交聚焦一个目的，说明改动、验证和剩余风险。提交前检查 `git diff --cached --stat` 与暂存差异。
- 提交运行所需的模型、贴图、音库和回放。缓存、依赖目录、个人设置、存档、密钥、证书、安装包和批量验收输出留在本地。
- 新增外部素材要记录来源、许可和加工方式。不要提交无分发授权的内容。
- 发布前在干净工作副本构建，核对签名、镜像校验和独立启动。区分本机测试签名与正式发行签名。
