# WorkBoard 部署指南：Google Cloud Run + TiDB Cloud Serverless（美区）

## 1. 准备 TiDB Cloud Serverless（\$0/月）

1. 登录 [TiDB Cloud](https://tidbcloud.com/)，选择 **AWS `us-west-2`（俄勒冈）** 或 **`us-east-1`（弗吉尼亚）** 创建免费 **Serverless** 集群。
2. 新建数据库 `wtc`（字符集 `utf8mb4`），点击 **Connect → Generate Password** 获取连接参数。
3. 使用 `mysqldump` 或迁移脚本将本地备份（`archive/wtc-local-backup-2026-11-28.sql`）导入云端 `wtc` 库。
4. 记下带 TLS 的连接串作为 `DATABASE_URL`：
   `mysql://<USER>:<PASS>@<HOST>:4000/wtc?ssl={"rejectUnauthorized":true}`

## 2. 配置 Google 一键登录（OAuth 2.0）

1. 打开 Google Cloud Console → **APIs & Services → Credentials → Create Credentials → OAuth client ID**。
2. Application type 选择 **Web application**。
3. 记下 `Client ID` 填入环境变量 `GOOGLE_CLIENT_ID`；Cloud Run 发布拿到域名后，把 `https://<你的域名>.run.app` 加到 **Authorized JavaScript origins**。
4. 在 `ALLOWED_EMAILS` 中配置允许访问的邮箱（第 1 个为 `admin` 管理员，其余为协作账号）。

## 3. Cloud Run 持续部署（连接 GitHub 自动发布）

1. 打开 Google Cloud Console → **Cloud Run → Create Service**，选择 **Continuously deploy from a repository (Cloud Build)**。
2. 关联 GitHub 仓库 `Geighlord007/CEO_Workboard`，分支选 `main`，Build 类型选 **Dockerfile**（`/Dockerfile`）。
3. 区域选择美区（与 TiDB 同侧，推荐 `us-west1` 对应 `us-west-2`，或 `us-east4` 对应 `us-east-1`）。
4. Authentication 选择 **Allow unauthenticated invocations**（应用自身已通过会话 JWT + 邮箱白名单鉴权）。
5. 端口填 `8080`，健康检查探针填 `/api/health`，并注入 `.env.production.example` 中的环境变量后部署。
