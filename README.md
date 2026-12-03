# WorkBoard · CEO & Chief-of-Staff Cockpit

面向初创团队（总助 + CEO 协作）的一体化 **驾驶舱 + CRM + 研究知识库 + 内置 AI 助理（`✦ 问底账`）+ MCP Server**。支持桌面端与手机端自适应访问，并内置只读周报页（`/r/:token`）与 Slack 1v1 机器人接口。

---

## 核心功能

### 1. 执行驾驶舱（`/`）
- **总览（12 列可拖拽缩放画板）**：业务管道总值（多币种折算）、近 14 天执行趋势、六大工作流实时状态、核心分子管线矩阵（点选展开浅色全貌抽屉）、融资/供应商/商机分布图（点击直达预筛选 CRM）、今日行动中心（8 类全量预警 + 在推项目比价 + Waiting On 卡点）、快捷链接。
- **本周推进**：按六大工作流（市场调研 / 工艺开发 / 产品开发 / 法规申报 / 商业开发 / 物流寄运）管理本周/下周任务，关联分子、阶段、合作方与云盘文档；含红灯风险、关键里程碑与月历视图。
- **内置 AI（`✦ 问底账` · `⌘K`）**：支持全库检索与分子管线一键全貌汇总，自动渲染可点击文档链接；涉及写库操作强制走「两段式预览 → 勾选确认 → 事务执行」。

### 2. 六大模块 CRM（`/crm`）
- **业务**：客户/合作方、商机（多币种 + Waiting On）、跟进记录、样品寄运（冷链/报关/运单）。
- **采购**：供应商管理、**询价比价总表**（桌面端对比表 + 手机端卡片视图）、合同/NDA 台账、付款节点。
- **融资**：按轮次独立推进的投资人/基金漏斗与跟进记录。
- **人脉**：独立人脉库（顾问/高管/学术/投资人等，支持多标签与外联状态）。
- **情报**：外部行业公司库、融资事件时间线，以及 **`01–08` + `98` 编号树研究报告知识库**（左侧目录树 + 右侧专题卡片 + 云盘直链）。
- **法规申报**：合规/GRAS 专项与 15 步子材料清单追踪（到期前自动进入本周待办与预警）。

### 3. MCP Server 与 Slack 机器人
- **`workboard-mcp`**：`npm run build:mcp` 构建单文件 MCP 服务，供外部 AI Agent 查询底账、分子全貌、经营周报或发起两段式写库提案。
- **Slack 1v1 接口**：`/api/slack/events`（HMAC-SHA256 验签 + 单用户白名单私信对话）与 `/api/cron/slack-briefing`（云端定时兜底推送，通过 `PUBLIC_APP_URL` 附带看板直达链接）。

---

## 技术栈与部署

| 层 | 选型 |
|---|---|
| 前端 | React 19 · TypeScript · Vite 7 · TailwindCSS · TanStack Query · React Router v7 |
| 后端 | Hono（API + 静态资源同端口）· tRPC v11 · superjson |
| 数据库 | Drizzle ORM · mysql2（生产：**TiDB Cloud Serverless**；本地开发：**MariaDB 10.11**） |
| 认证 | Google OAuth 一键登录 + 邮箱/密码兜底（`scrypt` + JWT Cookie；`ALLOWED_EMAILS` 白名单） |
| 容器部署 | 单一 Docker 镜像部署至 **Google Cloud Run**（详见 [DEPLOY-CLOUDRUN.md](./DEPLOY-CLOUDRUN.md)） |

---

## 快速开始

需要 Node.js ≥ 20 及 MySQL / MariaDB / TiDB 实例：

```bash
npm install
# 配置 .env（参考 .env.example，设置 DATABASE_URL / APP_SECRET / ALLOWED_EMAILS 等）
npm run dev      # 本地开发预览 http://localhost:3000（DEV 自动免登录）
npm run check    # TypeScript 类型检查
npm test         # 运行 Vitest 单元测试
npm run build    # 全量生产构建（前端 + 后端 + MCP Server）
```

> 公开仓库，请勿提交 `.env` 或任何生产密钥、域名与账号信息。
