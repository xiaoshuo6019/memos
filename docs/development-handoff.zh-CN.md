# 换电脑继续开发

适用项目：`memos-fork`，即个人 Memos 网页和服务端分支。

## 复制哪些文件

最稳妥的做法是复制整个 `memos-fork` 目录，再排除下面列出的可再生文件。
保留隐藏文件，尤其是 `.git/`、`.agents/`、`.github/`、`AGENTS.md`、`.gitignore`。
`.git/` 用于继续查看提交历史、分支和远程仓库。源码包括尚未提交和未跟踪的新文件；
只重新克隆 GitHub 仓库，或者只导出 `git diff`，都会遗漏未上传的新文件。

必须保留的主要内容：

- `web/`：前端源码、`public/`、测试、`package.json`、`pnpm-lock.yaml` 和构建配置。
- `cmd/`、`core/`、`server/`、`store/`、`internal/`、`provider/`、`filter/`、`markdown/`：服务端源码和测试。
- `proto/` 和 `web/src/types/proto/`：协议定义及生成代码。
- `store/migration/`：所有数据库的增量迁移和 `LATEST.sql`，不能遗漏。
- `scripts/`、`docs/`、根目录的 `go.mod`、`go.sum` 和其余项目配置文件。
- `docs/design/friends-moments-chat.md`：本次朋友圈、好友、私聊及三栏布局的设计与当前限制。

可以排除：

- `web/node_modules/`：到新电脑后重新安装。
- `web/dist/`、`server/frontend/dist/`：重新构建生成；编译 Go 主程序前先生成前端资源。
- `.tools/`：本机临时 Go 工具链、可执行文件、测试日志及造数脚本。
- `.social-qa/`：本地测试实例的数据，正式迁移不依赖这些测试账号。
- `build/`、`bin/`、`tmp/`、`.playwright-mcp/`、`.pnpm-store/` 和覆盖率报告等生成物。
- 上级目录的 `.go-cache/`、`.go-mod/`：本机 Go 缓存，不属于项目源码。

旁边的 `memos-web-app/` 是独立 Android 项目。继续开发 Android 时再另外完整复制；
本项目的网页版和服务端开发不依赖它。

## 在新电脑恢复开发

安装 Git、Go 1.27.4、Node.js 24 或更高版本、pnpm 11.0.1。
工具版本以 `go.mod`、`web/package.json` 和 `AGENTS.md` 为准。

在项目根目录执行：

```powershell
git status --short
go mod download
Set-Location web
pnpm install --frozen-lockfile
pnpm release
Set-Location ..
go run -buildvcs=true ./cmd/memos --port 8081 --data ./dev-data --config-dir ./dev-data
```

另开一个终端，在项目的 `web/` 中执行 `pnpm dev`，浏览器访问
`http://localhost:3001`。前端开发服务器默认代理到本机 `8081` 端口。
使用全新的 `dev-data` 目录会创建独立开发实例，首次访问需要完成初始化。
若系统要求 Go 模块目录位于 Git 的信任范围，先确认复制目录所有者，再按 Git 的提示处理。

继续交给 Codex 开发时，打开复制后的项目目录，说明“读取 `AGENTS.md`、
`docs/design/friends-moments-chat.md` 和当前未提交差异，继续开发”。
将自己的功能需求和未完成事项一起写进交接说明，方便新电脑接续工作。

## 本次交接状态（2026-11-30）

已完成本地三栏布局：左侧导航和设置、中间正文、右侧日历。
手机上左右侧栏分别通过导航按钮和“日期筛选”按钮打开。
朋友圈按本地日期从服务端分页筛选，笔记沿用原来的日期和标签筛选。
Explore、Space 和其他用户的笔记页面保持各自的笔记路由。
尚未部署到正式服务器，复制时务必带上当前工作目录中的未提交新文件。

本次验证结果：

- 前端类型检查和 Biome 检查通过，生产资源构建通过。
- 前端完整测试一轮通过：231 个文件、2094 项；之后补充 Explore 路由回归，相关 74 项测试再次通过。
- SQLite 社交权限、日期范围、跨日边界、分页和相关迁移测试通过。
- 实际浏览器验证通过：电脑三栏、390px 手机、左右抽屉、浏览器后退、笔记日期筛选，以及 768/1024/1100px 下没有横向溢出；未发现页面脚本错误。
- 全量后端检查仍有 Windows 环境相关失败：部分测试清理时数据库文件未释放、配置测试使用 Unix 绝对路径或需要符号链接权限。
- 当前本机无法执行 Go race 检查，Go 报告需要启用 cgo；MySQL/MariaDB/PostgreSQL 的数据库集成检查尚未完成。

换到具备对应工具链及数据库测试环境的电脑后，继续执行以下检查（这里使用 Bash 环境变量语法）：

~~~bash
DRIVER=sqlite go test -v ./store/...
go test -v -race ./server/... ./core/...
DRIVER=mysql go test -v ./store/test/...
DRIVER=mysql MYSQL_VARIANT=mariadb go test -v ./store/test/...
DRIVER=postgres go test -v ./store/test/...
~~~

## 如需同时迁移实际数据

开发源码和正式用户数据分开迁移。实际数据的位置以服务的 `--data`、`--config-dir`、
数据库 DSN 及 Docker 卷挂载为准。SQLite 实例需要在停止服务或完成一致性备份后
复制数据库及本地上传附件；MySQL/PostgreSQL 实例使用数据库备份和恢复工具。
同时带走正在使用的部署配置、配置目录、环境变量文件和附件存储设置。
本项目的 `.social-qa/data` 是测试库，不是用户正式服务器的数据库。

个人分支使用 schema `26.11.2`。正式升级前备份原数据库和附件；
不要用不支持该 schema 的旧版官方程序直接打开已升级的库。
