# 朋友圈预览版容器部署

个人镜像仓库为 ghcr.io/xiaoshuo6019/memos，预览通道标签为 social-preview。
正式使用前以 GitHub 的 Publish Personal Memos Image 构建成功记录为准。
这是个人分支，包含好友申请、文字朋友圈、文字私聊、三栏布局和日期筛选。
媒体私信、朋友圈评论、点赞和 Android 原生客户端适配尚未包含。

## 新建实例

把项目根目录的 compose.social.yaml 保存到服务器的一个独立目录中，在该目录执行：

~~~bash
docker compose -f compose.social.yaml pull
docker compose -f compose.social.yaml up -d
docker compose -f compose.social.yaml ps
~~~

浏览器访问服务器的 5230 端口，首次访问创建管理员账号。
数据保存在 YAML 同级的 memos-data 目录，容器重建后仍保留。
amd64 和 arm64 服务器会自动选择对应镜像。
访问地址如果经过反向代理，应使用 HTTPS，并在需要时设置实例的 canonical URL。

如果第一次发布后的 GHCR 包仍为 Private，应在该账号 Packages 中打开 memos 的
Package settings，将包设为 Public 后再公开分发 YAML；也可以先用自己的 GHCR
读取凭据登录。仓库公开与镜像包公开需要分别确认。

## 更新预览版

~~~bash
docker compose -f compose.social.yaml pull
docker compose -f compose.social.yaml up -d
~~~

social-preview 会跟随此分支通过检查的新构建。每个构建还提供 social-<提交SHA前12位>
标签，记录已验证的固定版本时使用该标签或镜像 digest。

## 已有实例升级

先停止旧实例并备份实际数据库及附件；确认旧实例的数据挂载路径，再将 YAML 的
volumes 改成原来的数据目录。不要误用新建的空目录，否则页面会表现为全新实例。
SQLite 最低直接升级基线为官方 v0.31.0；更老版本先按官方升级路径迁移。
使用外部数据库的实例还需要保留原有 driver、DSN 和附件存储配置。
本预览镜像以 SQLite 为验证目标。

本分支新增 schema 26.11.2，升级后不能直接换回不支持该 schema 的旧镜像。
需要回退时使用升级前的数据库与附件备份。
