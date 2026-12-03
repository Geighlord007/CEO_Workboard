import { useMemo, useState } from "react";
import { trpc } from "@/providers/trpc";
import { SAMPLE_STATUS, SAMPLE_STATUS_LABEL, SAMPLE_STATUS_COLOR } from "./crmMeta";
import { SAMPLE_DIRECTIONS, SAMPLE_DIRECTION_META, type SampleDirection } from "@contracts/crm";
import { MOLECULE_KEYS, MOLECULE_META, type MoleculeKey } from "@contracts/dash";
import type { Sample, Account, Opportunity } from "./types";

type FullSample = Sample & {
  supplierId?: number | null;
  direction?: string | null;
  molecule?: string | null;
  tempRequirement?: string | null;
  customsStatus?: string | null;
  hasCoa?: boolean | null;
};

const FINAL_STATUSES = new Set<string>(["passed", "failed", "delivered"]);
const FEEDBACK_STATUSES = new Set<string>(["testing", "retest"]);

export function SamplesPage({ isAdmin }: { isAdmin: boolean }) {
  const utils = trpc.useUtils();
  const { data: samples, isLoading } = trpc.crm.sample.list.useQuery({});
  const { data: accounts } = trpc.crm.account.list.useQuery();
  const { data: opps } = trpc.crm.opportunity.list.useQuery({});
  const { data: suppliers } = trpc.crm.supplier.list.useQuery();

  const [filterText, setFilterText] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("");
  const [showNew, setShowNew] = useState(false);

  const [newTitle, setNewTitle] = useState("");
  const [newDirection, setNewDirection] = useState<SampleDirection>("outbound_client");
  const [newMolecule, setNewMolecule] = useState<MoleculeKey | "">("");
  const [newOppId, setNewOppId] = useState("");
  const [newAccountId, setNewAccountId] = useState("");
  const [newSupplierId, setNewSupplierId] = useState("");
  const [newQty, setNewQty] = useState("");
  const [newTemp, setNewTemp] = useState("常温");
  const [newCustoms, setNewCustoms] = useState("");
  const [newHasCoa, setNewHasCoa] = useState(false);
  const [newSentAt, setNewSentAt] = useState("");
  const [newStatus, setNewStatus] = useState<Sample["status"]>("requested");
  const [editing, setEditing] = useState<null | {
    id: number; molecule: MoleculeKey | ""; tracking: string; customsStatus: string; tempRequirement: string; followUpAt: string;
  }>(null);

  const invalidateSample = () => {
    void utils.crm.sample.list.invalidate();
    void utils.ai.briefing.invalidate();
  };
  const create = trpc.crm.sample.create.useMutation({ onSuccess: invalidateSample });
  const update = trpc.crm.sample.update.useMutation({ onSuccess: invalidateSample });
  const remove = trpc.crm.sample.remove.useMutation({ onSuccess: invalidateSample });

  const list = (samples ?? []) as FullSample[];

  const accountMap = useMemo(() => {
    const map = new Map<number, string>();
    ((accounts ?? []) as Account[]).forEach((a) => map.set(a.id, a.name));
    return map;
  }, [accounts]);

  const supplierMap = useMemo(() => {
    const map = new Map<number, string>();
    (suppliers ?? []).forEach((s) => map.set(s.id, s.name));
    return map;
  }, [suppliers]);

  const oppMap = useMemo(() => {
    const map = new Map<number, string>();
    ((opps ?? []) as Opportunity[]).forEach((o) => map.set(o.id, o.title));
    return map;
  }, [opps]);

  const stats = useMemo(() => {
    const inTransit = list.filter((s) => !FINAL_STATUSES.has(s.status)).length;
    const pendingFeedback = list.filter((s) => FEEDBACK_STATUSES.has(s.status)).length;
    return { inTransit, pendingFeedback };
  }, [list]);

  const filtered = useMemo(() => {
    const t = filterText.trim().toLowerCase();
    return list.filter((s) => {
      const textOk = !t || `${s.title} ${s.customsStatus ?? ""} ${s.tempRequirement ?? ""}`.toLowerCase().includes(t);
      const statusOk = !filterStatus || s.status === filterStatus;
      return textOk && statusOk;
    });
  }, [list, filterText, filterStatus]);

  const submitNew = () => {
    const title = newTitle.trim();
    if (!title) return;
    create.mutate({
      title,
      direction: newDirection,
      molecule: newMolecule || null,
      opportunityId: newOppId ? Number(newOppId) : null,
      accountId: newAccountId ? Number(newAccountId) : null,
      supplierId: newSupplierId ? Number(newSupplierId) : null,
      qtySpec: newQty || null,
      tempRequirement: newTemp || null,
      customsStatus: newCustoms.trim() || null,
      hasCoa: newHasCoa,
      sentAt: newSentAt || null,
      status: newStatus,
    });
    setNewTitle("");
    setNewDirection("outbound_client");
    setNewMolecule("");
    setNewOppId("");
    setNewAccountId("");
    setNewSupplierId("");
    setNewQty("");
    setNewTemp("常温");
    setNewCustoms("");
    setNewHasCoa(false);
    setNewSentAt("");
    setNewStatus("requested");
    setShowNew(false);
  };

  const updateStatus = (s: Sample, status: Sample["status"]) => {
    update.mutate({ id: s.id, patch: { status } });
  };

  const updateFeedback = (s: Sample) => {
    const v = window.prompt("反馈摘要", s.feedback ?? "");
    if (v === null) return;
    update.mutate({ id: s.id, patch: { feedback: v || null } });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div
        className="ncard"
        style={{ display: "flex", flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center", padding: 12 }}
      >
        <input
          className="ninput"
          placeholder="按标题过滤…"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          style={{ flex: 1, minWidth: 120 }}
        />
        <select
          className="nselect"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          style={{ width: 120 }}
          aria-label="状态"
        >
          <option value="">全部状态</option>
          {SAMPLE_STATUS.map((s) => (
            <option key={s} value={s}>
              {SAMPLE_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <span className="nlabel" style={{ color: "var(--n-faint)" }}>
          在途 {stats.inTransit}
        </span>
        <span className="nlabel" style={{ color: "var(--n-faint)" }}>
          待反馈 {stats.pendingFeedback}
        </span>
        {isAdmin && (
          <button className="nbtn nbtn-accent" onClick={() => setShowNew(true)} disabled={create.isPending}>
            ＋ 新建样品
          </button>
        )}
      </div>

      {showNew && (
        <div
          className="ncard"
          style={{ display: "flex", flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center", padding: 12 }}
        >
          <input
            className="ninput"
            placeholder="样品标题 *"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            style={{ flex: 1, minWidth: 160 }}
          />
          <select
            className="nselect"
            value={newDirection}
            onChange={(e) => setNewDirection(e.target.value as SampleDirection)}
            style={{ width: 138 }}
            aria-label="流向"
          >
            {SAMPLE_DIRECTIONS.map((d) => (
              <option key={d} value={d}>{SAMPLE_DIRECTION_META[d].zh}</option>
            ))}
          </select>
          <select
            className="nselect"
            value={newMolecule}
            onChange={(e) => setNewMolecule(e.target.value as MoleculeKey | "")}
            style={{ width: 118 }}
            aria-label="分子"
          >
            <option value="">分子(可选)</option>
            {MOLECULE_KEYS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <select
            className="nselect"
            value={newAccountId}
            onChange={(e) => setNewAccountId(e.target.value)}
            style={{ width: 150 }}
            aria-label="关联客户"
          >
            <option value="">关联客户（可选）</option>
            {((accounts ?? []) as Account[]).map((a) => (
              <option key={a.id} value={String(a.id)}>{a.name}</option>
            ))}
          </select>
          <select
            className="nselect"
            value={newSupplierId}
            onChange={(e) => setNewSupplierId(e.target.value)}
            style={{ width: 160 }}
            aria-label="关联供应商/CDMO"
          >
            <option value="">关联供应商/CDMO（可选）</option>
            {(suppliers ?? []).map((s) => (
              <option key={s.id} value={String(s.id)}>{s.name}</option>
            ))}
          </select>
          <select
            className="nselect"
            value={newOppId}
            onChange={(e) => setNewOppId(e.target.value)}
            style={{ width: 150 }}
            aria-label="关联商机"
          >
            <option value="">关联商机（可选）</option>
            {((opps ?? []) as Opportunity[]).map((o) => (
              <option key={o.id} value={String(o.id)}>{o.title}</option>
            ))}
          </select>
          <select
            className="nselect"
            value={newTemp}
            onChange={(e) => setNewTemp(e.target.value)}
            style={{ width: 120 }}
            aria-label="温控要求"
          >
            <option value="常温">常温</option>
            <option value="2-8°C冷链">2-8°C 冷链</option>
            <option value="-20°C/-80°C干冰">干冰冷链</option>
          </select>
          <input
            className="ninput"
            placeholder="报关/鉴定状态（可选）"
            value={newCustoms}
            onChange={(e) => setNewCustoms(e.target.value)}
            style={{ width: 155 }}
          />
          <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, color: "#6F767E" }}>
            <input type="checkbox" checked={newHasCoa} onChange={(e) => setNewHasCoa(e.target.checked)} />
            含 COA
          </label>
          <input
            className="ninput"
            placeholder="数量/规格"
            value={newQty}
            onChange={(e) => setNewQty(e.target.value)}
            style={{ width: 120 }}
          />
          <input
            className="ninput"
            type="date"
            title="寄出日期（可选）"
            aria-label="寄出日期"
            value={newSentAt}
            onChange={(e) => setNewSentAt(e.target.value)}
            style={{ width: 140 }}
          />
          <select
            className="nselect"
            value={newStatus}
            onChange={(e) => setNewStatus(e.target.value as Sample["status"])}
            style={{ width: 120 }}
            aria-label="状态"
          >
            {SAMPLE_STATUS.map((s) => (
              <option key={s} value={s}>
                {SAMPLE_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
          <button className="nbtn" onClick={() => setShowNew(false)}>
            取消
          </button>
          <button className="nbtn nbtn-accent" onClick={submitNew} disabled={create.isPending}>
            保存
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="nlabel" style={{ textAlign: "center", padding: 40 }}>
          加载中<span className="n-blink">●</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="nlabel" style={{ textAlign: "center", padding: 40 }}>
          没有匹配的样品
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {filtered.map((s) => (
            <div
              key={s.id}
              className="ncard"
              style={{ display: "flex", flexDirection: "column", gap: 6, padding: 12 }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 13, color: "var(--n-text)", fontWeight: 600 }}>
                  #{s.id} {s.title}
                  {s.molecule && MOLECULE_META[s.molecule as MoleculeKey] && (
                    <span style={{ marginLeft: 6, fontSize: 10.5, fontWeight: 600, padding: "1px 7px", borderRadius: 999, background: MOLECULE_META[s.molecule as MoleculeKey].bg, color: MOLECULE_META[s.molecule as MoleculeKey].color }}>
                      {s.molecule}
                    </span>
                  )}
                  <span className="nlabel" style={{ marginLeft: 8, color: "var(--n-faint)" }}>
                    {s.opportunityId ? (oppMap.get(s.opportunityId) ?? `商机#${s.opportunityId}`) : ""}
                    {s.opportunityId && s.accountId ? " · " : ""}
                    {s.accountId ? (accountMap.get(s.accountId) ?? `客户#${s.accountId}`) : ""}
                  </span>
                </span>
                <span
                  className="nlabel"
                  style={{
                    color: SAMPLE_STATUS_COLOR[s.status],
                    border: `1px solid ${SAMPLE_STATUS_COLOR[s.status]}`,
                    borderRadius: 999,
                    padding: "2px 10px",
                  }}
                >
                  {SAMPLE_STATUS_LABEL[s.status]}
                </span>
              </div>
              <div className="nlabel" style={{ color: "var(--n-faint)", display: "flex", gap: 8, flexWrap: "wrap" }}>
                <span>{SAMPLE_DIRECTION_META[(s.direction as SampleDirection) || "outbound_client"]?.zh ?? "寄给客户"}</span>
                {s.supplierId ? <span>· 供应商：{supplierMap.get(s.supplierId) ?? `#${s.supplierId}`}</span> : null}
                {s.accountId ? <span>· 客户：{accountMap.get(s.accountId) ?? `#${s.accountId}`}</span> : null}
                {s.tempRequirement ? <span>· 温控：{s.tempRequirement}</span> : null}
                {s.customsStatus ? <span style={{ color: "#B56A00", fontWeight: 500 }}>· 报关：{s.customsStatus}</span> : null}
                {s.hasCoa != null ? <span>· {s.hasCoa ? "✓ 含 COA" : "无 COA"}</span> : null}
                {s.sentAt ? <span>· 寄出 {s.sentAt}</span> : null}
                {s.tracking ? <span>· 物流 {s.tracking}</span> : null}
              </div>
              {s.feedback && (
                <div className="nlabel" style={{ color: "var(--n-text)", whiteSpace: "pre-wrap" }}>
                  反馈：{s.feedback.length > 80 ? `${s.feedback.slice(0, 80)}…` : s.feedback}
                </div>
              )}
              {s.followUpAt && (
                <div className="nlabel" style={{ color: "var(--n-dim)" }}>
                  跟进 {s.followUpAt}
                </div>
              )}
              {isAdmin && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <select
                    className="nselect"
                    value={s.status}
                    onChange={(e) => updateStatus(s, e.target.value as Sample["status"])}
                    style={{ width: 120 }}
                    aria-label="状态"
                  >
                    {SAMPLE_STATUS.map((st) => (
                      <option key={st} value={st}>
                        {SAMPLE_STATUS_LABEL[st]}
                      </option>
                    ))}
                  </select>
                  <button className="nbtn" onClick={() => setEditing(editing?.id === s.id ? null : {
                    id: s.id, molecule: (s.molecule as MoleculeKey) ?? "", tracking: s.tracking ?? "",
                    customsStatus: s.customsStatus ?? "", tempRequirement: s.tempRequirement ?? "", followUpAt: s.followUpAt ?? "",
                  })}>
                    ✎ 编辑物流
                  </button>
                  <button className="nbtn" onClick={() => updateFeedback(s)}>
                    反馈
                  </button>
                  <button
                    className="nbtn nicon-danger"
                    onClick={() => {
                      if (window.confirm("确定删除该样品记录？")) {
                        remove.mutate({ id: s.id });
                      }
                    }}
                  >
                    删除
                  </button>
                </div>
              )}
              {editing?.id === s.id && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 12, background: "#F8F9FB", border: "1px solid #E5E7EB" }}>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
                    <label style={{ fontSize: 11.5, color: "#6F767E" }}>关联分子
                      <select className="nselect" style={{ width: "100%", marginTop: 4 }} value={editing.molecule} onChange={(e) => setEditing({ ...editing, molecule: e.target.value as MoleculeKey | "" })}>
                        <option value="">底盘菌株/通用</option>
                        {MOLECULE_KEYS.map((m) => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </label>
                    <label style={{ fontSize: 11.5, color: "#6F767E" }}>快递 / 运单号
                      <input className="ninput" style={{ width: "100%", marginTop: 4 }} placeholder="如 FedEx 38490221463" value={editing.tracking} onChange={(e) => setEditing({ ...editing, tracking: e.target.value })} />
                    </label>
                    <label style={{ fontSize: 11.5, color: "#6F767E" }}>温控要求
                      <input className="ninput" style={{ width: "100%", marginTop: 4 }} placeholder="如 冷链/干冰/常温" value={editing.tempRequirement} onChange={(e) => setEditing({ ...editing, tempRequirement: e.target.value })} />
                    </label>
                    <label style={{ fontSize: 11.5, color: "#6F767E" }}>下次跟踪日期
                      <input type="date" className="ninput" style={{ width: "100%", marginTop: 4 }} value={editing.followUpAt} onChange={(e) => setEditing({ ...editing, followUpAt: e.target.value })} />
                    </label>
                  </div>
                  <label style={{ fontSize: 11.5, color: "#6F767E" }}>当前物流 / 报关节点
                    <input className="ninput" style={{ width: "100%", marginTop: 4 }} placeholder="如：已空运到美国，预计周三发货" value={editing.customsStatus} onChange={(e) => setEditing({ ...editing, customsStatus: e.target.value })} />
                  </label>
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
                    <button className="nbtn" onClick={() => setEditing(null)}>取消</button>
                    <button className="nbtn nbtn-accent" onClick={() => {
                      update.mutate({
                        id: s.id,
                        patch: {
                          molecule: editing.molecule || null,
                          tracking: editing.tracking.trim() || null,
                          customsStatus: editing.customsStatus.trim() || null,
                          tempRequirement: editing.tempRequirement.trim() || null,
                          followUpAt: editing.followUpAt || null,
                        },
                      });
                      setEditing(null);
                    }}>保存物流</button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
