import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { trpc } from "@/providers/trpc";
import { DOC_SIGN_STATUSES, DOC_SIGN_STATUS_META, type DocSignStatus } from "@contracts/crm";

const DOC_KIND_CN: Record<string, string> = {
  contract: "合同/MTA/MSA",
  nda: "保密协议(NDA)",
  quote: "报价单",
  proposal: "方案",
  coa: "质检COA",
  report: "报告",
  qualification: "资质证明",
  caseStudy: "案例",
  other: "其他",
};
const SUBJECT_CN: Record<string, string> = {
  supplier: "供应商",
  compliance: "法规申报",
  account: "客户",
  opportunity: "商机",
};

type FilterKey = "all" | "monetary" | "nda_mta" | "missing_archive" | "pending" | "signed";
type SubjectKind = "supplier" | "compliance" | "account" | "opportunity";

const isNdaOrMta = (r: { kind?: string | null; title: string }) =>
  r.kind === "nda" || /\b(nda|mta)\b|保密协议|材料转移/i.test(r.title);

/** 全局合同台账：集中管理所有合同/NDA 的签署状态、云盘归档与邮箱原件链接 */
export function ContractsPage({ isAdmin }: { isAdmin: boolean }) {
  const utils = trpc.useUtils();
  const { data: rows = [], isLoading } = trpc.crm.doc.listAll.useQuery();
  const { data: suppliers = [] } = trpc.crm.supplier.list.useQuery();
  const { data: compliances = [] } = trpc.crm.compliance.list.useQuery();
  const { data: accounts = [] } = trpc.crm.account.list.useQuery();
  const { data: opps = [] } = trpc.crm.opportunity.list.useQuery({});

  const [filter, setFilter] = useState<FilterKey>("all");
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<null | {
    id: number; title: string; url: string; threadUrl: string; expiresAt: string; signedAt: string;
  }>(null);

  const [subjectType, setSubjectType] = useState<SubjectKind>("supplier");
  const [subjectId, setSubjectId] = useState<string>("");
  const [kind, setKind] = useState("contract");
  const [title, setTitle] = useState("");
  const [signStatus, setSignStatus] = useState<DocSignStatus>("waiting_us");
  const [expiresAt, setExpiresAt] = useState("");
  const [url, setUrl] = useState("");
  const [threadUrl, setThreadUrl] = useState("");

  const refresh = () => {
    void utils.crm.doc.listAll.invalidate();
    void utils.crm.doc.list.invalidate();
    void utils.ai.briefing.invalidate();
  };
  const create = trpc.crm.doc.create.useMutation({
    onSuccess: () => {
      refresh();
      setTitle(""); setUrl(""); setThreadUrl(""); setExpiresAt(""); setSubjectId(""); setCreating(false);
    },
  });
  const update = trpc.crm.doc.update.useMutation({ onSuccess: refresh });
  const remove = trpc.crm.doc.remove.useMutation({ onSuccess: refresh });

  const subjectOptions = useMemo(() => {
    if (subjectType === "supplier") return suppliers.map((s) => ({ id: s.id, label: s.name }));
    if (subjectType === "compliance") return compliances.map((c) => ({ id: c.id, label: c.title }));
    if (subjectType === "account") return accounts.map((a) => ({ id: a.id, label: a.name }));
    return opps.map((o) => ({ id: o.id, label: o.title }));
  }, [subjectType, suppliers, compliances, accounts, opps]);

  const ndaMtaCnt = rows.filter((r) => isNdaOrMta(r)).length;
  const monetaryCnt = rows.length - ndaMtaCnt;
  const missingCnt = rows.filter((r) => r.missingArchive).length;
  const pendingCnt = rows.filter((r) => r.signStatus === "draft" || r.signStatus === "waiting_us" || r.signStatus === "waiting_them").length;
  const signedCnt = rows.filter((r) => r.signStatus === "signed").length;

  const filtered = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === "monetary" && isNdaOrMta(r)) return false;
      if (filter === "nda_mta" && !isNdaOrMta(r)) return false;
      if (filter === "missing_archive" && !r.missingArchive) return false;
      if (filter === "pending" && !["draft", "waiting_us", "waiting_them"].includes(r.signStatus ?? "draft")) return false;
      if (filter === "signed" && r.signStatus !== "signed") return false;
      if (!kw) return true;
      return `${r.title} ${r.subjectName} ${DOC_KIND_CN[r.kind ?? "other"] ?? ""}`.toLowerCase().includes(kw);
    });
  }, [rows, filter, q]);

  const pill = (on: boolean, warn?: boolean): React.CSSProperties => ({
    background: on ? "#1F2128" : warn ? "#FEF4E6" : undefined,
    color: on ? "#FFFFFF" : warn ? "#B56A00" : undefined,
    borderColor: on ? "#1F2128" : warn ? "#F5D7A8" : undefined,
    fontWeight: on || warn ? 600 : 400,
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="ncard" style={{ display: "flex", flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center", padding: 12 }}>
        <button className="nbtn" style={pill(filter === "all")} onClick={() => setFilter("all")}>全部 ({rows.length})</button>
        <button className="nbtn" style={pill(filter === "monetary")} onClick={() => setFilter("monetary")}>涉资金合同 ({monetaryCnt})</button>
        <button className="nbtn" style={pill(filter === "nda_mta")} onClick={() => setFilter("nda_mta")}>NDA / MTA ({ndaMtaCnt})</button>
        <button className="nbtn" style={pill(filter === "missing_archive", missingCnt > 0)} onClick={() => setFilter("missing_archive")}>
          ⚠ 待补云盘 ({missingCnt})
        </button>
        <button className="nbtn" style={pill(filter === "pending")} onClick={() => setFilter("pending")}>待签 ({pendingCnt})</button>
        <button className="nbtn" style={pill(filter === "signed")} onClick={() => setFilter("signed")}>已双签 ({signedCnt})</button>
        <input className="ninput" style={{ flex: 1, minWidth: 150 }} placeholder="搜合同名 / 供应商 / 法规项目…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="nbtn nbtn-accent" onClick={() => setCreating(true)}>＋ 登记合同</button>
      </div>

      {isLoading ? (
        <div className="nlabel" style={{ textAlign: "center", padding: 36 }}>加载中<span className="n-blink">●</span></div>
      ) : filtered.length === 0 ? (
        <div className="ncard" style={{ padding: 32, textAlign: "center", color: "#8B919A", fontSize: 13 }}>
          暂无符合条件的合同记录；点击右上角「＋ 登记合同」挂接，或在任意供应商 / 法规卷宗抽屉中挂接后自动汇总到这里。
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {filtered.map((d) => {
            const st = (d.signStatus as DocSignStatus | null) ?? "draft";
            const stMeta = DOC_SIGN_STATUS_META[st] ?? DOC_SIGN_STATUS_META.draft;
            const isEdit = editing?.id === d.id;
            const isNonMoney = isNdaOrMta(d);
            return (
              <div key={d.id} className="ncard" style={{ padding: 14, gap: 8, background: d.missingArchive ? "#FFFDF7" : undefined, borderColor: d.missingArchive ? "#F5D7A8" : undefined }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: isNonMoney ? "#F1F2F4" : "#FEF4E6", color: isNonMoney ? "#4B5563" : "#B56A00", fontWeight: 600 }}>
                    {isNonMoney ? "NDA / MTA" : "涉资金合同"}
                  </span>
                  <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: "#EEF2FF", color: "#4B57E8", fontWeight: 500 }}>
                    {DOC_KIND_CN[d.kind ?? "other"] ?? d.kind}
                  </span>
                  <span style={{ fontSize: 14, fontWeight: 600, color: "#1F2128" }}>{d.title}</span>
                  <span style={{ fontSize: 11.5, color: "#6F767E", background: "#F5F6F8", padding: "2px 8px", borderRadius: 999 }}>
                    {SUBJECT_CN[d.subjectType] ?? d.subjectType} · {d.subjectName}
                  </span>
                  <span style={{ fontSize: 11, color: "#8B919A" }}>v{d.version}</span>
                  <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <select
                      className="nselect"
                      style={{ width: 114, fontSize: 11, padding: "3px 7px", color: stMeta.color, fontWeight: 500 }}
                      value={st}
                      onChange={(e) => update.mutate({ id: d.id, patch: { signStatus: e.target.value as DocSignStatus } })}
                    >
                      {DOC_SIGN_STATUSES.map((s) => <option key={s} value={s}>{DOC_SIGN_STATUS_META[s].zh}</option>)}
                    </select>
                    <button
                      className="nbtn"
                      style={{ fontSize: 11, color: d.missingArchive ? "#B56A00" : undefined, borderColor: d.missingArchive ? "#F5D7A8" : undefined }}
                      onClick={() => setEditing(isEdit ? null : { id: d.id, title: d.title, url: d.url ?? "", threadUrl: d.threadUrl ?? "", expiresAt: d.expiresAt ?? "", signedAt: d.signedAt ?? "" })}
                    >
                      {isEdit ? "收起" : d.missingArchive ? "补云盘链接" : "✎ 编辑"}
                    </button>
                    {isAdmin && (
                      <button className="nicon" style={{ color: "#D64545" }} title="删除" onClick={() => { if (window.confirm(`确定删除合同「${d.title}」？`)) remove.mutate({ id: d.id }); }}>×</button>
                    )}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", fontSize: 12 }}>
                  {d.url ? (
                    <a href={d.url} target="_blank" rel="noopener noreferrer" style={{ color: "#138A53", fontWeight: 600, textDecoration: "none" }}>✓ 云盘归档 ↗</a>
                  ) : d.missingArchive ? (
                    <span style={{ color: "#B56A00", fontWeight: 600 }}>⚠ 待补云盘归档（请将终版 PDF 存入 Google Drive 后粘贴链接）</span>
                  ) : (
                    <span style={{ color: "#8B919A" }}>未挂云盘文件</span>
                  )}
                  {d.threadUrl && (
                    <a href={d.threadUrl} target="_blank" rel="noopener noreferrer" style={{ color: "#4B57E8", fontWeight: 500, textDecoration: "none" }}>邮箱原件 ↗</a>
                  )}
                  {d.signedAt && <span style={{ color: "#6F767E" }}>签署日：{d.signedAt}</span>}
                  {d.expiresAt && <span style={{ color: "#6F767E" }}>到期日：{d.expiresAt}</span>}
                </div>
                {isEdit && editing && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 12, background: "#F8F9FB", border: "1px solid #E5E7EB" }}>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 }}>
                      <label style={{ fontSize: 11.5, color: "#6F767E" }}>合同名称
                        <input className="ninput" style={{ width: "100%", marginTop: 4 }} value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
                      </label>
                      <label style={{ fontSize: 11.5, color: "#6F767E" }}>签署日期
                        <input type="date" className="ninput" style={{ width: "100%", marginTop: 4 }} value={editing.signedAt} onChange={(e) => setEditing({ ...editing, signedAt: e.target.value })} />
                      </label>
                      <label style={{ fontSize: 11.5, color: "#6F767E" }}>到期日期
                        <input type="date" className="ninput" style={{ width: "100%", marginTop: 4 }} value={editing.expiresAt} onChange={(e) => setEditing({ ...editing, expiresAt: e.target.value })} />
                      </label>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      <label style={{ fontSize: 11.5, color: "#6F767E" }}>云盘归档链接（Google Drive）
                        <input className="ninput" style={{ width: "100%", marginTop: 4 }} placeholder="https://drive.google.com/file/d/..." value={editing.url} onChange={(e) => setEditing({ ...editing, url: e.target.value })} />
                      </label>
                      <label style={{ fontSize: 11.5, color: "#6F767E" }}>邮箱合同原链接（Gmail）
                        <input className="ninput" style={{ width: "100%", marginTop: 4 }} placeholder="https://mail.google.com/mail/u/?authuser=..." value={editing.threadUrl} onChange={(e) => setEditing({ ...editing, threadUrl: e.target.value })} />
                      </label>
                    </div>
                    <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
                      <button className="nbtn" onClick={() => setEditing(null)}>取消</button>
                      <button className="nbtn nbtn-accent" onClick={() => {
                        update.mutate({ id: editing.id, patch: { title: editing.title.trim() || d.title, url: editing.url.trim() || null, threadUrl: editing.threadUrl.trim() || null, signedAt: editing.signedAt || null, expiresAt: editing.expiresAt || null } });
                        setEditing(null);
                      }}>保存修改</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {creating && typeof document !== "undefined" && createPortal(
        <div role="dialog" aria-modal="true" aria-label="登记合同" onMouseDown={(e) => { if (e.target === e.currentTarget) setCreating(false); }} style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(15,23,42,0.32)", backdropFilter: "blur(2px)", display: "grid", placeItems: "center", padding: 16 }}>
          <div style={{ width: "min(500px, 100%)", background: "#fff", borderRadius: 18, padding: 20, boxShadow: "0 20px 50px rgba(15,23,42,0.22)", display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: 15, fontWeight: 600 }}>登记合同 / 协议</span>
              <button className="nicon" onClick={() => setCreating(false)}>×</button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "120px 1fr", gap: 8 }}>
              <label style={{ fontSize: 12, color: "#6F767E" }}>关联类型
                <select className="nselect" style={{ width: "100%", marginTop: 4 }} value={subjectType} onChange={(e) => { setSubjectType(e.target.value as SubjectKind); setSubjectId(""); }}>
                  <option value="supplier">供应商</option>
                  <option value="compliance">法规申报</option>
                  <option value="account">客户</option>
                  <option value="opportunity">商机</option>
                </select>
              </label>
              <label style={{ fontSize: 12, color: "#6F767E" }}>关联对象 *
                <select className="nselect" style={{ width: "100%", marginTop: 4 }} value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
                  <option value="">请选择具体对象…</option>
                  {subjectOptions.map((opt) => <option key={opt.id} value={opt.id}>{opt.label}</option>)}
                </select>
              </label>
            </div>
            <label style={{ fontSize: 12, color: "#6F767E" }}>合同名称 *
              <input className="ninput" style={{ width: "100%", marginTop: 4 }} placeholder="如：Acies Bio 菌株开发服务合同 V2" value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
              <label style={{ fontSize: 12, color: "#6F767E" }}>文件类型
                <select className="nselect" style={{ width: "100%", marginTop: 4 }} value={kind} onChange={(e) => setKind(e.target.value)}>
                  {Object.entries(DOC_KIND_CN).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
              <label style={{ fontSize: 12, color: "#6F767E" }}>签署状态
                <select className="nselect" style={{ width: "100%", marginTop: 4 }} value={signStatus} onChange={(e) => setSignStatus(e.target.value as DocSignStatus)}>
                  {DOC_SIGN_STATUSES.map((s) => <option key={s} value={s}>{DOC_SIGN_STATUS_META[s].zh}</option>)}
                </select>
              </label>
              <label style={{ fontSize: 12, color: "#6F767E" }}>到期日期
                <input type="date" className="ninput" style={{ width: "100%", marginTop: 4 }} value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
              </label>
            </div>
            <label style={{ fontSize: 12, color: "#6F767E" }}>云盘归档链接（Google Drive，缺失将自动提醒补档）
              <input className="ninput" style={{ width: "100%", marginTop: 4 }} placeholder="https://drive.google.com/file/d/..." value={url} onChange={(e) => setUrl(e.target.value)} />
            </label>
            <label style={{ fontSize: 12, color: "#6F767E" }}>邮箱合同原链接（Gmail）
              <input className="ninput" style={{ width: "100%", marginTop: 4 }} placeholder="https://mail.google.com/mail/u/?authuser=..." value={threadUrl} onChange={(e) => setThreadUrl(e.target.value)} />
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              <button className="nbtn" onClick={() => setCreating(false)}>取消</button>
              <button className="nbtn nbtn-accent" disabled={!title.trim() || !subjectId || create.isPending} onClick={() => create.mutate({ subjectType, subjectId: Number(subjectId), kind: kind as never, title: title.trim(), signStatus, expiresAt: expiresAt || null, url: url.trim() || null, threadUrl: threadUrl.trim() || null })}>
                保存
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
