import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { trpc } from "@/providers/trpc";
import {
  COMPLIANCE_CATEGORIES,
  COMPLIANCE_CATEGORY_META,
  COMPLIANCE_MAIN_STAGES,
  COMPLIANCE_STAGES,
  COMPLIANCE_STAGE_META,
  normalizeComplianceStage,
  type ComplianceCategory,
  type ComplianceStage,
} from "@contracts/crm";
import { DocsSection } from "./EntitySubSections";
import { ComplianceMaterialsSection } from "./ComplianceMaterialsSection";
import { MOLECULE_KEYS, MOLECULE_META, type MoleculeKey } from "@contracts/dash";

/** 合规注册 (GRAS/FDA)、菌株商业授权 IP 与公司治理/财税审计 轻量专项台账 */
export function CompliancePage({ isAdmin }: { isAdmin: boolean }) {
  const utils = trpc.useUtils();
  const { data: rows = [], isLoading } = trpc.crm.compliance.list.useQuery();
  const [catFilter, setCatFilter] = useState<string>("all");
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [editing, setEditing] = useState<null | {
    id: number; molecule: MoleculeKey | ""; dueDate: string; owner: string; scopeRights: string; docUrl: string;
  }>(null);

  const [category, setCategory] = useState<ComplianceCategory>("regulatory");
  const [molecule, setMolecule] = useState<MoleculeKey | "">("");
  const [title, setTitle] = useState("");
  const [counterparty, setCounterparty] = useState("");
  const [stage, setStage] = useState<ComplianceStage>("intake_eval");
  const [scopeRights, setScopeRights] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [owner, setOwner] = useState("");
  const [docUrl, setDocUrl] = useState("");

  const refresh = () => {
    void utils.crm.compliance.list.invalidate();
    void utils.ai.briefing.invalidate();
  };
  const create = trpc.crm.compliance.create.useMutation({
    onSuccess: () => {
      refresh();
      setMolecule(""); setTitle(""); setCounterparty(""); setScopeRights(""); setDueDate(""); setOwner(""); setDocUrl(""); setCreating(false);
    },
  });
  const update = trpc.crm.compliance.update.useMutation({ onSuccess: refresh });
  const remove = trpc.crm.compliance.remove.useMutation({
    onSuccess: () => {
      refresh();
      setExpandedId(null);
    },
  });

  const filtered = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (catFilter !== "all" && r.category !== catFilter) return false;
      if (!kw) return true;
      return `${r.title} ${r.counterparty ?? ""} ${r.scopeRights ?? ""} ${r.owner ?? ""}`.toLowerCase().includes(kw);
    });
  }, [rows, catFilter, q]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="ncard" style={{ display: "flex", flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center", padding: 12 }}>
        <button className="nbtn" style={catFilter === "all" ? { background: "#1F2128", color: "#fff" } : undefined} onClick={() => setCatFilter("all")}>
          全部 ({rows.length})
        </button>
        {COMPLIANCE_CATEGORIES.map((c) => {
          const cnt = rows.filter((r) => r.category === c).length;
          return (
            <button key={c} className="nbtn" style={catFilter === c ? { background: "#1F2128", color: "#fff" } : undefined} onClick={() => setCatFilter(c)}>
              {COMPLIANCE_CATEGORY_META[c].zh} ({cnt})
            </button>
          );
        })}
        <input className="ninput" style={{ flex: 1, minWidth: 150 }} placeholder="搜分子 / 申报项目 / 顾问机构…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="nbtn nbtn-accent" onClick={() => setCreating(true)}>＋ 新建申报卷宗</button>
      </div>

      {isLoading ? (
        <div className="nlabel" style={{ textAlign: "center", padding: 36 }}>加载中<span className="n-blink">●</span></div>
      ) : filtered.length === 0 ? (
        <div className="ncard" style={{ padding: 32, textAlign: "center", color: "#8B919A", fontSize: 13 }}>
          暂无法规申报卷宗，点击右上角「＋ 新建申报卷宗」录入（如 BLG US GRAS、bLF Novel Food 等）。
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {filtered.map((r) => {
            const curStage = normalizeComplianceStage(r.stage);
            const stMeta = COMPLIANCE_STAGE_META[curStage];
            const catMeta = COMPLIANCE_CATEGORY_META[r.category as ComplianceCategory] ?? COMPLIANCE_CATEGORY_META.regulatory;
            const expanded = expandedId === r.id;
            const stepIdx = COMPLIANCE_MAIN_STAGES.indexOf(curStage as (typeof COMPLIANCE_MAIN_STAGES)[number]);
            return (
              <div key={r.id} className="ncard" style={{ padding: 14, gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: "#F5F6F8", color: "#4B57E8", fontWeight: 500 }}>
                    {catMeta.zh}
                  </span>
                  {r.molecule && MOLECULE_META[r.molecule as MoleculeKey] && (
                    <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: MOLECULE_META[r.molecule as MoleculeKey].bg, color: MOLECULE_META[r.molecule as MoleculeKey].color, fontWeight: 600 }}>
                      {r.molecule}
                    </span>
                  )}
                  <span style={{ fontSize: 14, fontWeight: 600, color: "#1F2128" }}>{r.title}</span>
                  {r.counterparty && <span style={{ fontSize: 12, color: "#6F767E" }}>· {r.counterparty}</span>}
                  <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6 }}>
                    <select
                      className="nselect"
                      style={{ width: 162, fontSize: 11, padding: "3px 8px", color: stMeta.color, fontWeight: 500 }}
                      value={curStage}
                      onChange={(e) => update.mutate({ id: r.id, patch: { stage: e.target.value as ComplianceStage } })}
                    >
                      {COMPLIANCE_STAGES.map((s) => <option key={s} value={s}>{COMPLIANCE_STAGE_META[s].zh}</option>)}
                    </select>
                    <button className="nbtn" style={{ fontSize: 11 }} onClick={() => setEditing(editing?.id === r.id ? null : {
                      id: r.id, molecule: (r.molecule as MoleculeKey) ?? "", dueDate: r.dueDate ?? "",
                      owner: r.owner ?? "", scopeRights: r.scopeRights ?? "", docUrl: r.docUrl ?? "",
                    })}>
                      ✎ 编辑
                    </button>
                    <button className="nbtn" style={{ fontSize: 11 }} onClick={() => setExpandedId(expanded ? null : r.id)}>
                      {expanded ? "收起清单" : `流程与材料 (${r.materialDone}/${r.materialTotal})`}
                    </button>
                    {isAdmin && (
                      <button className="nicon" style={{ color: "#D64545" }} title="删除" onClick={() => { if (window.confirm(`确定删除「${r.title}」？`)) remove.mutate({ id: r.id }); }}>×</button>
                    )}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                  {COMPLIANCE_MAIN_STAGES.map((st, idx) => {
                    const m = COMPLIANCE_STAGE_META[st];
                    const active = curStage === st;
                    const passed = stepIdx >= 0 && idx < stepIdx;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => update.mutate({ id: r.id, patch: { stage: st } })}
                        title={`点击切换到：${m.zh}`}
                        style={{
                          fontSize: 11,
                          padding: "3px 8px",
                          borderRadius: 999,
                          border: active ? `1px solid ${m.color}` : "1px solid #E5E7EB",
                          background: active ? m.color : passed ? "#E7F7EF" : "#F8F9FB",
                          color: active ? "#fff" : passed ? "#138A53" : "#6F767E",
                          fontWeight: active || passed ? 600 : 400,
                          cursor: "pointer",
                        }}
                      >
                        {passed ? "✓ " : ""}{m.short}
                      </button>
                    );
                  })}
                  {curStage === "restricted" && (
                    <span style={{ fontSize: 11, padding: "3px 8px", borderRadius: 999, background: "#FDECEC", color: "#D64545", fontWeight: 600 }}>
                      ● 卡点 / 补材料
                    </span>
                  )}
                </div>
                {r.materialTotal > 0 && (
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 11.5 }}>
                    <div style={{ flex: 1, minWidth: 120, maxWidth: 200, height: 6, borderRadius: 999, background: "#EEF0F4", overflow: "hidden" }}>
                      <div style={{ width: `${Math.round((r.materialDone / r.materialTotal) * 100)}%`, height: "100%", borderRadius: 999, background: r.materialAlertCount > 0 ? "#D64545" : r.materialDone === r.materialTotal ? "#138A53" : "#4B57E8" }} />
                    </div>
                    <span style={{ color: "#374151", fontWeight: 500 }}>已完成 {r.materialDone}/{r.materialTotal} 步</span>
                    {r.currentStepTitle && (
                      <span style={{ color: "#4B57E8", fontWeight: 500 }}>当前：{r.currentStepTitle}</span>
                    )}
                    {r.nextDueDate ? (
                      <span style={{ color: "#B56A00", background: "#FEF4E6", padding: "1px 7px", borderRadius: 999, fontWeight: 600 }}>
                        下一节点 {r.nextDueDate}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setExpandedId(r.id)}
                        style={{ fontSize: 11, color: "#6F767E", background: "#F5F6F8", border: "1px dashed #D1D5DB", borderRadius: 999, padding: "1px 8px", cursor: "pointer" }}
                      >
                        未排截止日 · 点击设置时间节点
                      </button>
                    )}
                    {r.materialAlertCount > 0 && (
                      <span style={{ color: "#D64545", fontWeight: 600 }}>
                        ● {r.materialAlertCount} 项逾期/卡点{r.nextBlocker ? `（${r.nextBlocker}）` : ""}
                      </span>
                    )}
                  </div>
                )}
                {r.scopeRights && (
                  <div style={{ fontSize: 12.5, color: "#374151", background: "#F8F9FB", padding: "7px 10px", borderRadius: 8 }}>
                    <strong>申报说明：</strong>{r.scopeRights}
                  </div>
                )}
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 11.5, color: "#6F767E" }}>
                  {r.owner && <span>负责/卡点方：{r.owner}</span>}
                  {r.dueDate && <span>关键日期：{r.dueDate}</span>}
                  {r.docUrl && <a href={r.docUrl} target="_blank" rel="noopener noreferrer" style={{ color: "#4B57E8" }}>主文档链接 ↗</a>}
                </div>
                {editing?.id === r.id && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 12, borderRadius: 12, background: "#F8F9FB", border: "1px solid #E5E7EB" }}>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
                      <label style={{ fontSize: 11.5, color: "#6F767E" }}>关联分子
                        <select className="nselect" style={{ width: "100%", marginTop: 4 }} value={editing.molecule} onChange={(e) => setEditing({ ...editing, molecule: e.target.value as MoleculeKey | "" })}>
                          <option value="">底盘菌株/通用</option>
                          {MOLECULE_KEYS.map((m) => <option key={m} value={m}>{m} ({MOLECULE_META[m].zh})</option>)}
                        </select>
                      </label>
                      <label style={{ fontSize: 11.5, color: "#6F767E" }}>截止 / 提醒日期
                        <input type="date" className="ninput" style={{ width: "100%", marginTop: 4 }} value={editing.dueDate} onChange={(e) => setEditing({ ...editing, dueDate: e.target.value })} />
                      </label>
                      <label style={{ fontSize: 11.5, color: "#6F767E" }}>负责人 / 卡点方
                        <input className="ninput" style={{ width: "100%", marginTop: 4 }} placeholder="如：Adam / 外部顾问" value={editing.owner} onChange={(e) => setEditing({ ...editing, owner: e.target.value })} />
                      </label>
                      <label style={{ fontSize: 11.5, color: "#6F767E" }}>主文档链接（Google Drive / 邮件）
                        <input className="ninput" style={{ width: "100%", marginTop: 4 }} placeholder="https://…" value={editing.docUrl} onChange={(e) => setEditing({ ...editing, docUrl: e.target.value })} />
                      </label>
                    </div>
                    <label style={{ fontSize: 11.5, color: "#6F767E" }}>申报说明 / 关键要求
                      <textarea className="ninput" rows={2} style={{ width: "100%", marginTop: 4, resize: "vertical" }} placeholder="记录申报范围、关键要求或当前卡点" value={editing.scopeRights} onChange={(e) => setEditing({ ...editing, scopeRights: e.target.value })} />
                    </label>
                    <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
                      <button className="nbtn" onClick={() => setEditing(null)}>取消</button>
                      <button className="nbtn nbtn-accent" onClick={() => {
                        update.mutate({
                          id: r.id,
                          patch: {
                            molecule: editing.molecule || null,
                            dueDate: editing.dueDate || null,
                            owner: editing.owner.trim() || null,
                            scopeRights: editing.scopeRights.trim() || null,
                            docUrl: editing.docUrl.trim() || null,
                          },
                        });
                        setEditing(null);
                      }}>保存修改</button>
                    </div>
                  </div>
                )}
                {expanded && (
                  <>
                    <DocsSection subjectType="compliance" subjectId={r.id} isAdmin={isAdmin} />
                    <ComplianceMaterialsSection complianceId={r.id} category={r.category} molecule={r.molecule} dossierTitle={r.title} />
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      {creating && typeof document !== "undefined" && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label="新建合规/IP专项"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setCreating(false); }}
          style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(15,23,42,0.32)", backdropFilter: "blur(2px)", display: "grid", placeItems: "center", padding: 16 }}
        >
          <div style={{ width: "min(480px, 100%)", background: "#fff", borderRadius: 18, padding: 20, boxShadow: "0 20px 50px rgba(15,23,42,0.22)", display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: 15, fontWeight: 600 }}>新建法规申报卷宗</span>
              <button className="nicon" onClick={() => setCreating(false)}>×</button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
              <label style={{ fontSize: 12, color: "#6F767E" }}>申报路径
                <select className="nselect" style={{ width: "100%", marginTop: 4 }} value={category} onChange={(e) => setCategory(e.target.value as ComplianceCategory)}>
                  {COMPLIANCE_CATEGORIES.map((c) => <option key={c} value={c}>{COMPLIANCE_CATEGORY_META[c].zh}</option>)}
                </select>
              </label>
              <label style={{ fontSize: 12, color: "#6F767E" }}>关联分子
                <select className="nselect" style={{ width: "100%", marginTop: 4 }} value={molecule} onChange={(e) => setMolecule(e.target.value as MoleculeKey | "")}>
                  <option value="">通用/未指定</option>
                  {MOLECULE_KEYS.map((m) => <option key={m} value={m}>{m} ({MOLECULE_META[m].zh})</option>)}
                </select>
              </label>
              <label style={{ fontSize: 12, color: "#6F767E" }}>当前阶段
                <select className="nselect" style={{ width: "100%", marginTop: 4 }} value={stage} onChange={(e) => setStage(e.target.value as (typeof COMPLIANCE_STAGES)[number])}>
                  {COMPLIANCE_STAGES.map((s) => <option key={s} value={s}>{COMPLIANCE_STAGE_META[s].zh}</option>)}
                </select>
              </label>
            </div>
            <label style={{ fontSize: 12, color: "#6F767E" }}>申报项目名称 *
              <input className="ninput" style={{ width: "100%", marginTop: 4 }} placeholder="如：BLG US GRAS 申报 / bLF 欧盟 Novel Food" value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ fontSize: 12, color: "#6F767E" }}>合作顾问 / 监管机构
                <input className="ninput" style={{ width: "100%", marginTop: 4 }} placeholder="如：美安康 ACC Lab / FDA" value={counterparty} onChange={(e) => setCounterparty(e.target.value)} />
              </label>
              <label style={{ fontSize: 12, color: "#6F767E" }}>目标截止日期（可选）
                <input type="date" className="ninput" style={{ width: "100%", marginTop: 4 }} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </label>
            </div>
            <label style={{ fontSize: 12, color: "#6F767E" }}>申报说明 / 关键要求
              <textarea className="ninput" rows={2} style={{ width: "100%", marginTop: 4, resize: "vertical" }} placeholder="如：目标申报地区、专家组审评范围或当前关键要求" value={scopeRights} onChange={(e) => setScopeRights(e.target.value)} />
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ fontSize: 12, color: "#6F767E" }}>负责/跟进人
                <input className="ninput" style={{ width: "100%", marginTop: 4 }} placeholder="如：Adam / 外部律师" value={owner} onChange={(e) => setOwner(e.target.value)} />
              </label>
              <label style={{ fontSize: 12, color: "#6F767E" }}>主文档链接（可选）
                <input className="ninput" style={{ width: "100%", marginTop: 4 }} placeholder="https://…" value={docUrl} onChange={(e) => setDocUrl(e.target.value)} />
              </label>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              <button className="nbtn" onClick={() => setCreating(false)}>取消</button>
              <button
                className="nbtn nbtn-accent"
                disabled={!title.trim() || create.isPending}
                onClick={() => create.mutate({ category, molecule: molecule || null, title: title.trim(), counterparty: counterparty.trim() || null, stage, scopeRights: scopeRights.trim() || null, dueDate: dueDate || null, owner: owner.trim() || null, docUrl: docUrl.trim() || null })}
              >
                {create.isPending ? "保存中…" : "创建专项"}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
