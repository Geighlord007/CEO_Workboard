# AGENTS.md · WorkBoard（CEO_Workboard 代码仓库规范）

> 本仓库为**公开代码仓库**。严禁在源码、文档或提交记录中写入任何真实生产域名、个人/公司邮箱、密钥、数据库连接串或网盘目录 ID。
> 唯一真源：`db/schema.ts`、`contracts/*`、`api/*Router.ts`。

## 1) 架构速览

面向研发/业务小团队（总助 `admin` + 老板协作）的一体化驾驶舱 + CRM + 内置 AI + MCP Server：
- **页面**：`/`（总览 12 列可拖拽缩放驾驶舱 + 本周推进）、`/crm`（业务 / 采购 / 融资 / 人脉 / 情报 / 法规申报）、`/data`（仅 admin 原始表浏览）、`/login`、`/r/:token`（只读周报）。
- **核心目录**：
  - `api/`：Hono + tRPC 后端（`boot.ts`、`briefing.ts`、`agent.ts`、`agentTools.ts`、`slackBot.ts`、`lib/schemaUpgrade.ts`、`*Router.ts`）
  - `mcp/`：本地/插件用 `workboard-mcp` Server（打包输出 `dist/workboard-mcp.js`）
  - `contracts/`：前后端共享枚举、双语标签与 AI 指令白名单（`crm.ts`、`dash.ts`、`commands.ts`、`stepDiff.ts`）
  - `db/schema.ts`：Drizzle MySQL 表结构唯一真源（含运营表、情报与研究报告表 `research_reports`、法规与材料清单 `compliance_items`/`compliance_materials`、合同 `docs`、询价 `rfqs`、付款 `payment_milestones`）
  - `src/`：React 19 + Vite 7 + TanStack Query + `react-router` v7 前端（桌面端 + 手机端响应式）

## 2) 硬性红线

1. **密钥与隐私零入仓**：`APP_SECRET`、`DATABASE_URL`、`GOOGLE_CLIENT_ID`、`LLM_*`、`SLACK_*`、`PUBLIC_APP_URL` 等全部走环境变量或未跟踪 `.env`。
2. **数据隔离与安全写库**：
   - 本地调试优先连隔离的便携 MariaDB，未经用户确认不得向生产 TiDB 写入测试数据、删除线上记录或推送 `main`。
   - AI（`✦ 问底账` / `workboard-mcp` / Slack Bot）写库强制走两段式审批（`proposalStore` 预览确认 → 原子执行），模型工具清单严禁暴露直接写入或删除工具。
3. **幂等表结构升级**：兼容本地 MariaDB 10.11 与云端 TiDB Cloud Serverless；新增列/表同步写入 `db/schema.ts` 与 `api/lib/schemaUpgrade.ts`（`ensureV4Schema()` 幂等执行）。
4. **本地开发守卫**：`/api/auth/dev-login` 仅在 `viteDevMode()`（`api/boot.ts`）下注册，勿改回只判断 `NODE_ENV`。
5. **路由依赖**：前端使用 `react-router`（v7），勿引入 `react-router-dom`。
6. **时区统一**：今日、本周（周一）、逾期与倒计时统一按 `Asia/Shanghai` 计算。

## 3) 改动完成门槛

改完代码按顺序验证通过后再提交：
```bash
npx tsc --noEmit   # 零类型错误
npm test           # Vitest 单元测试全绿（含 AI 工具只读红线与 Slack 验签测试）
npm run build      # 构建前端 dist/public + 后端 dist/boot.js + dist/workboard-mcp.js
```

## 4) 本地常用命令

```bash
npm run dev        # 启动本地预览 http://localhost:3000（DEV 自动免登录）
npm run check      # TypeScript 类型检查
npm test           # 运行单元测试
npm run build      # 生产全量构建（前端 + 后端 + MCP Server）
```

_文档与代码冲突时以代码为准，并同步更新本文档。_
