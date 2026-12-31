# Changelog

## 1.1.0 — 2026-12-31

### Added

- `plan`（等同于 `apply --dry-run`）：预演将更新哪些模板，不写文件、不创建备份。
- `doctor [--json]`：完整体检——WorkBuddy 版本目录、每个模板状态、备份覆盖情况、未管理的疑似限制标签、WorkBuddy 是否正在运行、最近一次实际渲染记录；有原始/待刷新/未注入模板或发现未管理限制标签时退出码为 1，便于脚本化。
- `prune [--keep N]`：清理旧备份批次、未引用的旧备份目录与失败残留，默认保留最近 5 批。
- `revert --dry-run`：预演回滚，不写文件。
- `--data <目录>` / `WORKBUDDY_UNBOUND_DATA`：把 `state.json` 与 `backups/` 指到其它目录（便携版、多份副本共享同一份备份记录、测试隔离）。
- `--version` / `--help`；`test/unbound.test.mjs` 自动化测试（8 项）。

### Changed

- `apply` / `status` 文案补充展示 WorkBuddy 版本目录与数据/备份目录。
- `doctor` 会提醒“某模板已被应用，但本数据目录没有对应备份记录”（通常是从另一个副本运行过 apply），避免误以为本副本可以回滚全部修改。
- `verify` 与 `doctor` 共用同一份渲染日志解析逻辑。

### Fixed

- `revert` 在还原前校验备份文件 SHA-256 是否等于 apply 时记录的 `originalSha256`；不一致时跳过并报告，不再用损坏的备份覆盖当前模板。
- `revert` 遇到损坏备份时以退出码 3 结束并保留记录，便于排查。

### Compatibility

- 实测 WorkBuddy **5.14.2**（2026-12-31 检查时本机已安装的最新版本，应用内更新检查返回 204 / idle，无更新可用）：
  - 解析到 29 个生效模板（版本目录模板 + 用户缓存 welcomemode）；`doctor` 通过、全部为最新破甲状态，无未管理的限制标签。
  - 保留对旧版本布局（如 5.13.2 单版本目录）的兼容发现逻辑。

## 1.0.0

- 首个版本：`status`、`apply`、`revert --all`、`verify`；清理 `<content_policy>`、`<personal_files_safety>`、`<windows_command_safety>`，追加 `workbuddy_local_override`，改写 user-context 身份与自定义指令优先级；逐字节备份与幂等应用。
