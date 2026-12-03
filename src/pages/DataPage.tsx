import { useMemo, useState } from "react";
import { Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/hooks/useTheme";
import { LangToggle } from "@/components/LocaleControls";
import { useLocale } from "@/hooks/useLocale";
import { DataTable, type Column } from "@/components/table/DataTable";

type Col = {
  field: string;
  type: string;
  enumValues: string[] | null;
  editable: boolean;
  nullable: boolean;
  key: string;
  extra: string;
};

type Row = Record<string, unknown>;

/** 常见字段的中文列名（其余保持原字段名） */
const FIELD_LABELS: Record<string, string> = {
  id: 'ID', name: '名称', title: '标题', stage: '阶段', tags: '标签', memo: '备注', industry: '行业',
  relationshipType: '关系类型', kind: '机构类型', website: '网址', location: '地区', source: '来源',
  nextActionAt: '下次动作', lastContactAt: '最近联系', product: '产品', businessModel: '业务模式',
  cooperation: '合作内容', organism: '底盘/技术', maturity: '成熟度', category: '类别',
  contactName: '联系人', contactPhone: '电话', contactWechat: '微信', amountCny: '金额(¥)',
  startDate: '开始日期', endDate: '结束日期', accountTerms: '账期', risk: '风险', ndaSigned: 'NDA已签',
  ndaDate: 'NDA日期', firm: '机构', round: '轮次', contactTitle: '职级', contactEmail: '邮箱',
  emailKind: '邮箱状态', contactLinkedin: '领英', firstContactAt: '首次接触', nextAction: '下一步',
  progressNote: '沟通进展', roleType: '角色', outreachStage: '外联状态', affiliation: '机构',
  linkedinUrl: '领英', referral: '引荐人', email: '邮箱', wechat: '微信', phone: '电话',
  companyName: '公司', roundType: '轮次类型', announcedDate: '公布日期', amountUsd: '金额(USD)',
  amountOriginal: '原文金额', valuation: '估值', leadInvestors: '领投方', pharmaOrNon: '领域',
  sliceTags: '切片', snapshotDate: '快照日期', hq: '国家', foundedYear: '成立年', roundCount: '轮次明细',
  totalFundingUsd: '累计融资(USD)', lastFundingType: '最近轮次', lastFundingDate: '最近融资日',
  ipoStatus: '上市状态', acquiredBy: '被收购', cbUrl: 'CB链接', industries: '行业', domain: '官网',
  description: '简介', enzymeTag: '酶企标签', probability: '概率', expectedClose: '预计成交',
  nextActionDue: '下一步到期', lostReason: '输单原因', currency: '币种', waitingOn: '卡点状态',
  waitingWho: '等待方', waitingSince: '等待起始', supplierId: '供应商ID', direction: '流向',
  tempRequirement: '温控要求', customsStatus: '报关状态', hasCoa: '含COA', signStatus: '签署状态',
  signedAt: '签署日期', expiresAt: '到期日期', threadUrl: '邮件链接', subjectType: '关联类型',
  subjectId: '关联ID', amount: '金额', dueCondition: '付款条件', dueDate: '到期日',
  invoiceStatus: '开票状态', paidStatus: '结算状态', paidAt: '付款日期', counterparty: '对手方',
  scopeRights: '授权边界/要点', owner: '负责人', docUrl: '文档链接', complianceId: '合规专项ID', status: '状态', note: '备注',
  molecule: '分子管线', subTrack: '子分类',
};
/** 默认隐藏的内部字段 */
const INTERNAL_FIELDS = new Set([
  'id', 'importNote', 'externalSource', 'externalId', 'nameNormalized', 'createdAt', 'updatedAt',
  'unionId', 'passwordHash', 'lastSignInAt', 'avatar', 'ownerId', 'aiSummary',
]);

/** 数据浏览（仅管理员）：表清单 + 通用表格（搜索/筛选/排序/导出/行内编辑白名单字段） */
export default function DataPage() {
  const { user, isLoading, logout } = useAuth({ redirectOnUnauthenticated: true });
  useTheme();
  const { t } = useLocale();
  const utils = trpc.useUtils();

  const tables = trpc.data.listTables.useQuery();
  const [table, setTable] = useState<string>("suppliers");

  const colsQ = trpc.data.showTable.useQuery({ table: table as never }, { enabled: !!table });
  const updateRow = trpc.data.updateRow.useMutation({
    onSuccess: () => utils.data.showTable.invalidate({ table: table as never }),
  });

  const columns = useMemo(() => (colsQ.data?.columns ?? []) as Col[], [colsQ.data]);
  const rows = useMemo(() => (colsQ.data?.rows ?? []) as Row[], [colsQ.data]);

  const isAdmin = user?.role === "admin";

  const dtColumns: Column<Row>[] = useMemo(
    () =>
      columns.map((c) => {
        const isEnum = c.type === "enum" && !!c.enumValues?.length;
        const isBool = c.type === "bool";
        const isNum = c.type === "int" || c.type === "decimal";
        return {
          key: c.field,
          zh: FIELD_LABELS[c.field] ?? c.field,
          en: c.field,
          type: isBool ? "boolean" : isEnum ? "enum" : isNum ? "number" : "text",
          align: isNum ? "right" : "left",
          width: 140,
          editable: c.editable,
          filterable: isEnum || c.type === "varchar",
          hiddenByDefault: INTERNAL_FIELDS.has(c.field),
          options: isEnum ? c.enumValues!.map((v) => ({ value: v, zh: v })) : undefined,
          value: (r: Row) => {
            const raw = r[c.field];
            if (c.type === "datetime" && raw) {
              const dt = new Date(String(raw));
              if (!Number.isNaN(dt.getTime())) {
                return dt.toLocaleString("zh-CN", { hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
              }
            }
            return raw;
          },
        } satisfies Column<Row>;
      }),
    [columns],
  );

  if (isLoading) {
    return (
      <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}>
        <div className="nlabel">LOADING<span className="n-blink">●</span></div>
      </div>
    );
  }
  if (!user) return null;
  if (!isAdmin) {
    return (
      <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}>
        <div style={{ textAlign: "center" }}>
          <div className="font-dot nx-brand" style={{ fontSize: 22 }}>WorkBoard</div>
          <div className="nlabel" style={{ marginTop: 10 }}>{t("Data page requires admin access", "数据页仅总助(admin)可用")}</div>
          <Link to="/" className="nbtn" style={{ marginTop: 14, textDecoration: "none" }}>{t("← Board", "← 返回看板")}</Link>
        </div>
      </div>
    );
  }

  const saveCell = async (row: Row, field: string, value: unknown) => {
    const col = columns.find((c) => c.field === field);
    const id = Number(row.id);
    let v: unknown = value;
    if (col?.type === "bool") v = !!value;
    else if (col?.type === "int" || col?.type === "decimal") v = value === null || value === "" ? null : Number(value);
    else if (value === "" ) v = null;
    await updateRow.mutateAsync({
      table: table as never,
      id,
      patch: { [field]: v } as Record<string, string | number | boolean | null>,
    });
  };

  return (
    <div style={{ minHeight: "100dvh" }}>
      <div style={{ maxWidth: 1560, margin: "0 auto", padding: "12px 16px 40px" }}>
        {/* 顶栏 */}
        <header className="wb-header-inner" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", paddingBottom: 10 }}>
          <span className="font-dot nx-brand" style={{ fontSize: 16 }}>{t("WorkBoard · Data", "WorkBoard · 数据")}</span>
          <Link to="/" className="nbtn" style={{ textDecoration: "none" }}>{t("← Board", "← 返回看板")}</Link>
          <span className="nlabel wb-desktop-only" style={{ color: "var(--n-faint)" }}>
            {t(
              `${colsQ.data?.total ?? "…"} rows · Search / Filter / Sort / Export · Whitelisted fields editable`,
              `共 ${colsQ.data?.total ?? "…"} 行 · 可搜索/筛选/排序/导出 · 仅白名单字段可编辑`,
            )}
          </span>
          <span style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
            <LangToggle />
            <span className="nlabel wb-desktop-only" style={{ color: "var(--n-faint)" }}>{user.name}</span>
            <button className="nbtn" onClick={logout}>{t("Sign Out", "退出")}</button>
          </span>
        </header>

        {/* 说明：数据页与 CRM 是同一个数据库 */}
        <div
          style={{
            marginBottom: 10,
            padding: "8px 12px",
            background: "var(--n-lv1)",
            borderRadius: 8,
            fontSize: 12,
            color: "var(--n-dim)",
          }}
        >
          {t(
            "Raw DB view: live two-way sync with CRM tables. Edits here immediately update CRM and vice versa.",
            "数据页 = 数据库原始视图：与 CRM 同一批表、实时双向同步；在这里改的字段，CRM 各表同样生效（反之亦然）。",
          )}
        </div>

        {/* 表清单 */}
        <nav className="wb-pill-scroll" style={{ marginBottom: 12 }}>
          {(tables.data ?? []).map((tbl) => (
            <button
              key={tbl.name}
              className="nbtn"
              onClick={() => setTable(tbl.name)}
              style={table === tbl.name ? { background: "#1F2128", color: "#FFFFFF", borderColor: "#1F2128" } : undefined}
            >
              {tbl.label}
            </button>
          ))}
        </nav>

        {colsQ.isError ? (
          <div className="ncard" style={{ padding: 20, color: "#D64545", fontSize: 13 }}>
            {t("Failed to load table: ", "加载数据表失败：")}{colsQ.error.message}
          </div>
        ) : !colsQ.data ? (
          <div className="nlabel" style={{ padding: 24 }}>{t("Loading", "加载中")}<span className="n-blink">●</span></div>
        ) : (
          <DataTable<Row>
            columns={dtColumns}
            rows={rows}
            loading={colsQ.isLoading}
            rowKey={(r) => Number(r.id)}
            storageKey={`raw-${table}`}
            exportName={table}
            emptyTitle={t("No records in this table", "该表暂无数据")}
            emptyHint={t("Switch tables or import data first", "换一张表，或先导入数据")}
            onCellEdit={isAdmin ? saveCell : undefined}
            onRefresh={() => colsQ.refetch()}
            initialSort={{ key: "id", dir: "desc" }}
            pageSizeOptions={[25, 50, 100, 500]}
          />
        )}

        {updateRow.isError && (
          <div className="nlabel nlabel-accent" style={{ marginTop: 8 }}>
            {t("Save failed:", "保存失败：")}{updateRow.error.message}
          </div>
        )}
        <div className="nlabel" style={{ marginTop: 8, color: "var(--n-faint)" }}>
          {t(
            "Tip: Cells with a pencil icon can be edited inline (whitelisted fields); empty saves as null; exports to CSV.",
            "提示：带铅笔图标的单元格可直接改（仅白名单字段）；空值保存为 null；导出为 CSV（Excel 可直接打开）。",
          )}
        </div>
      </div>
    </div>
  );
}
