import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import {
  BookOpen,
  CheckCircle2,
  Circle,
  ExternalLink,
  FileText,
  FlaskConical,
  Plus,
  Scale,
  ShieldCheck,
  Truck,
  Wallet,
  X,
} from "lucide-react";
import { trpc } from "@/providers/trpc";
import { thisMondayStr, todayStr } from "@/lib/dates";
import {
  MOLECULE_META,
  SUB_TRACK_LABEL,
  SUB_TRACK_OPTIONS,
  normalizeTrack,
  type MoleculeKey,
} from "@contracts/dash";
import {
  COMPLIANCE_STAGE_META,
  DOC_SIGN_STATUS_META,
  PAYMENT_PAID_META,
  formatAmount,
  normalizeComplianceStage,
  type DocSignStatus,
} from "@contracts/crm";

export type MoleculeTab = "all" | "process_dev" | "product_dev" | "regulatory" | "logistics";
export type MoleculeTarget = MoleculeKey | "CHASSIS";

const RFQ_STATUS_CN: Record<string, { zh: string; color: string; bg: string }> = {
  asking: { zh: "询价中", color: "#B56A00", bg: "#FEF4E6" },
  comparing: { zh: "比价中", color: "#4B57E8", bg: "#EEF2FF" },
  chosen: { zh: "已定标", color: "#138A53", bg: "#E7F7EF" },
  dropped: { zh: "已淘汰", color: "#8B919A", bg: "#F1F2F4" },
};
const SAMPLE_STATUS_CN: Record<string, string> = {
  requested: "待寄出", sent: "已寄出", in_transit: "清关/在途", delivered: "已签收",
  testing: "测试中", passed: "通过", failed: "未通过", retest: "复测",
};

const cardStyle: React.CSSProperties = {
  background: "#FFFFFF",
  borderRadius: 16,
  border: "1px solid #EAEDF2",
  overflow: "hidden",
};

const cardHeaderStyle: React.CSSProperties = {
  padding: "13px 18px",
  borderBottom: "1px solid #F3F4F6",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 10,
};

export function MoleculeDrawer({
  molecule,
  initialTab,
  onClose,
}: {
  molecule: MoleculeTarget;
  initialTab: MoleculeTab;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<MoleculeTab>(initialTab);
  const [showAdd, setShowAdd] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newSub, setNewSub] = useState("");
  const [newPartner, setNewPartner] = useState("");
  const [newDue, setNewDue] = useState("");
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.crm.molecule.dossier.useQuery({ molecule });

  useEffect(() => { setTab(initialTab); }, [initialTab, molecule]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const refresh = () => {
    void utils.crm.molecule.dossier.invalidate({ molecule });
    void utils.ai.briefing.invalidate();
    void utils.task.listWeek.invalidate();
  };
  const toggleTask = trpc.task.toggle.useMutation({ onSuccess: refresh });
  const createTask = trpc.task.create.useMutation({
    onSuccess: () => {
      refresh();
      setNewTitle(""); setNewPartner(""); setNewDue(""); setNewSub("");
      setShowAdd(false);
    },
  });

  const meta = molecule === "CHASSIS"
    ? { label: "菌株", zh: "底盘 / 通用平台", color: "#1F2128", bg: "#EEF0F4" }
    : MOLECULE_META[molecule];

  const today = todayStr();
  const allTasks = data?.tasks ?? [];
  const openTasks = allTasks.filter((t) => !t.done);
  const overdueCount = openTasks.filter((t) => t.dueDate && t.dueDate < today).length;
  const filteredTasks = tab === "all" ? allTasks : allTasks.filter((t) => normalizeTrack(t.track) === tab);

  const addTrack = tab === "all" ? "process_dev" : tab;
  const subOpts = SUB_TRACK_OPTIONS[addTrack] ?? [];
  const rfqCount = data?.rfqs.length ?? 0;
  const docCount = data?.docs.length ?? 0;
  const payCount = data?.payments.length ?? 0;
  const compCount = data?.compliances.length ?? 0;
  const sampleCount = data?.samples.length ?? 0;
  const reportCount = data?.reports?.length ?? 0;

  const showRfqs = (tab === "all" || tab === "product_dev" || tab === "process_dev") && rfqCount > 0;
  const showDocs = (tab === "all" || tab === "process_dev" || tab === "product_dev" || tab === "regulatory") && docCount > 0;
  const showPays = (tab === "all" || tab === "process_dev" || tab === "product_dev") && payCount > 0;
  const showComp = (tab === "all" || tab === "regulatory") && compCount > 0;
  const showSamples = (tab === "all" || tab === "logistics") && sampleCount > 0;
  const showReports = tab === "all" && reportCount > 0;

  const countByTrack = (k: MoleculeTab) => {
    if (k === "all") return openTasks.length;
    if (k === "regulatory") return openTasks.filter((t) => normalizeTrack(t.track) === k).length + compCount;
    if (k === "logistics") return openTasks.filter((t) => normalizeTrack(t.track) === k).length + sampleCount;
    return openTasks.filter((t) => normalizeTrack(t.track) === k).length;
  };

  const tabs: Array<{ key: MoleculeTab; label: string }> = [
    { key: "all", label: "全部" },
    { key: "process_dev", label: "Process Dev" },
    { key: "product_dev", label: "Product Dev" },
    { key: "regulatory", label: "Regulatory" },
    { key: "logistics", label: "Logistics" },
  ];

  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${meta.label} 管线详情`}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: "fixed", inset: 0, zIndex: 9998,
        background: "rgba(15, 23, 42, 0.28)", backdropFilter: "blur(4px)",
        display: "flex", justifyContent: "flex-end",
      }}
    >
      <div className="wb-mol-drawer">
        {/* 顶部标题 + KPI 摘要 + 下划线分段导航 */}
        <div style={{ background: "#FFFFFF", borderBottom: "1px solid #EAEDF2", flexShrink: 0 }}>
          <div style={{ padding: "18px 24px 12px", display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontWeight: 700, fontSize: 12.5, padding: "3px 11px", borderRadius: 999, background: meta.bg, color: meta.color, letterSpacing: "0.02em" }}>
                  {meta.label}
                </span>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "#1F2128", letterSpacing: "-0.02em" }}>
                  {meta.zh}
                </h2>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", fontSize: 12, color: "#6F767E" }}>
                <span>在推事项 <b style={{ color: "#1F2128" }}>{openTasks.length}</b>{overdueCount > 0 && <b style={{ color: "#D64545", marginLeft: 4 }}>({overdueCount} 逾期)</b>}</span>
                <span style={{ color: "#E5E7EB" }}>|</span>
                <span>询价比价 <b style={{ color: "#1F2128" }}>{rfqCount}</b></span>
                <span style={{ color: "#E5E7EB" }}>|</span>
                <span>合同与报价 <b style={{ color: "#1F2128" }}>{docCount}</b></span>
                <span style={{ color: "#E5E7EB" }}>|</span>
                <span>法规/寄样 <b style={{ color: "#1F2128" }}>{compCount + sampleCount}</b></span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              style={{
                width: 32, height: 32, borderRadius: 10, border: "1px solid #EAEDF2",
                background: "#FFFFFF", color: "#6F767E", display: "inline-flex",
                alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0,
              }}
            >
              <X size={16} />
            </button>
          </div>

          <div style={{ padding: "0 24px", display: "flex", gap: 20, overflowX: "auto" }}>
            {tabs.map((tb) => {
              const active = tab === tb.key;
              const cnt = countByTrack(tb.key);
              return (
                <button
                  key={tb.key}
                  type="button"
                  onClick={() => setTab(tb.key)}
                  style={{
                    position: "relative", padding: "10px 2px 11px", border: "none", background: "transparent",
                    fontSize: 13, fontWeight: active ? 600 : 500, color: active ? "#1F2128" : "#6F767E",
                    cursor: "pointer", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 6,
                    borderBottom: active ? "2px solid #1F2128" : "2px solid transparent",
                    marginBottom: -1, transition: "color 0.15s ease",
                  }}
                >
                  <span>{tb.label}</span>
                  {cnt > 0 && (
                    <span style={{
                      fontSize: 11, fontWeight: 600, padding: "0 6px", borderRadius: 999,
                      background: active ? "#1F2128" : "#F1F2F5", color: active ? "#FFFFFF" : "#6F767E",
                    }}>
                      {cnt}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 内容画布 */}
        <div style={{ flex: 1, overflow: "auto", padding: "18px 24px 28px", display: "flex", flexDirection: "column", gap: 16 }}>
          {isLoading ? (
            <div style={{ ...cardStyle, padding: 40, textAlign: "center", color: "#9CA3AF", fontSize: 13 }}>
              正在聚合 {meta.label} 跨表数据…
            </div>
          ) : (
            <>
              {/* 1. 在推事项与参与方 */}
              <section style={cardStyle}>
                <div style={cardHeaderStyle}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <FlaskConical size={15} color="#4B57E8" />
                    <span style={{ fontSize: 14, fontWeight: 600, color: "#1F2128" }}>在推事项与参与方</span>
                    <span style={{ fontSize: 11.5, fontWeight: 600, padding: "1px 8px", borderRadius: 999, background: "#F3F4F6", color: "#4B5563" }}>
                      {filteredTasks.filter((t) => !t.done).length} 进行中
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAdd((v) => !v)}
                    style={{
                      display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600,
                      padding: "4px 10px", borderRadius: 999, border: "1px solid #D8DDFB",
                      background: showAdd ? "#1F2128" : "#EEF2FF", color: showAdd ? "#FFFFFF" : "#4B57E8", cursor: "pointer",
                    }}
                  >
                    <Plus size={13} /> {showAdd ? "收起" : "新增事项"}
                  </button>
                </div>

                {showAdd && (
                  <div style={{ padding: "12px 18px", background: "#F9FAFB", borderBottom: "1px solid #EEF0F4", display: "flex", flexDirection: "column", gap: 8 }}>
                    <input
                      className="ninput"
                      style={{ width: "100%", background: "#FFFFFF", fontSize: 13, padding: "8px 11px", borderRadius: 10 }}
                      placeholder={`输入 ${meta.label} 新事项标题（如：2×5L 小试发酵数据复盘）…`}
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                    />
                    <div style={{ display: "grid", gridTemplateColumns: subOpts.length > 0 ? "1fr 1fr 130px auto" : "1fr 130px auto", gap: 8 }}>
                      {subOpts.length > 0 && (
                        <select className="nselect" style={{ background: "#FFFFFF", fontSize: 12, borderRadius: 8 }} value={newSub} onChange={(e) => setNewSub(e.target.value)}>
                          <option value="">阶段 / 子类</option>
                          {subOpts.map((s) => <option key={s.value} value={s.value}>{s.zh}</option>)}
                        </select>
                      )}
                      <input className="ninput" style={{ background: "#FFFFFF", fontSize: 12, borderRadius: 8 }} placeholder="合作方 / CRO / CMO" value={newPartner} onChange={(e) => setNewPartner(e.target.value)} />
                      <input type="date" className="ninput" style={{ background: "#FFFFFF", fontSize: 12, borderRadius: 8 }} value={newDue} onChange={(e) => setNewDue(e.target.value)} />
                      <button
                        type="button"
                        disabled={!newTitle.trim() || createTask.isPending}
                        onClick={() => createTask.mutate({
                          title: newTitle.trim(),
                          track: addTrack,
                          molecule: molecule === "CHASSIS" ? null : molecule,
                          subTrack: newSub || null,
                          partnerName: newPartner.trim() || null,
                          dueDate: newDue || null,
                          weekOf: thisMondayStr(),
                        })}
                        style={{
                          padding: "0 14px", borderRadius: 8, border: "none", background: "#4B57E8",
                          color: "#FFFFFF", fontSize: 12.5, fontWeight: 600, cursor: "pointer",
                          opacity: !newTitle.trim() || createTask.isPending ? 0.5 : 1,
                        }}
                      >
                        保存
                      </button>
                    </div>
                  </div>
                )}

                {filteredTasks.length === 0 ? (
                  <div style={{ padding: "22px 18px", textAlign: "center", fontSize: 12.5, color: "#9CA3AF" }}>
                    该维度暂无待办事项，点击右上角「＋ 新增事项」即可记录。
                  </div>
                ) : (
                  <div>
                    {filteredTasks.map((t, idx) => {
                      const overdue = !t.done && t.dueDate && t.dueDate < today;
                      return (
                        <div
                          key={t.id}
                          style={{
                            padding: "12px 18px",
                            borderTop: idx > 0 ? "1px solid #F3F4F6" : undefined,
                            display: "flex", alignItems: "flex-start", gap: 11,
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => toggleTask.mutate({ id: t.id, done: !t.done, day: today })}
                            style={{ border: "none", background: "transparent", padding: "2px 0 0", cursor: "pointer", color: t.done ? "#138A53" : "#CBD5E1", flexShrink: 0 }}
                            aria-label={t.done ? "标为未完成" : "标为已完成"}
                          >
                            {t.done ? <CheckCircle2 size={17} /> : <Circle size={17} />}
                          </button>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13.5, fontWeight: 500, color: t.done ? "#9CA3AF" : "#1F2128", textDecoration: t.done ? "line-through" : "none", lineHeight: 1.45 }}>
                              {t.title}
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 5 }}>
                              {t.subTrack && SUB_TRACK_LABEL[t.subTrack] && (
                                <span style={{ fontSize: 11, padding: "1px 8px", borderRadius: 6, background: "#F3F4F6", color: "#4B5563", fontWeight: 500 }}>
                                  {SUB_TRACK_LABEL[t.subTrack].zh}
                                </span>
                              )}
                              {t.partnerName && (
                                <span style={{ fontSize: 11, padding: "1px 8px", borderRadius: 6, background: "#FEF4E6", color: "#B56A00", fontWeight: 600 }}>
                                  {t.partnerName}
                                </span>
                              )}
                              {t.dueDate && (
                                <span style={{ fontSize: 11, padding: "1px 8px", borderRadius: 6, background: overdue ? "#FDECEC" : "#F8F9FB", color: overdue ? "#D64545" : "#6F767E", fontWeight: 600 }}>
                                  {overdue ? `逾期 · ${t.dueDate}` : `截止 ${t.dueDate}`}
                                </span>
                              )}
                              {t.link && (
                                <a href={t.link} target="_blank" rel="noopener noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11, padding: "1px 8px", borderRadius: 6, background: "#EEF2FF", color: "#4B57E8", textDecoration: "none", fontWeight: 600 }}>
                                  云盘 <ExternalLink size={10} />
                                </a>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* 2. 询价比价 */}
              {showRfqs && (
                <section style={cardStyle}>
                  <div style={cardHeaderStyle}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <Scale size={15} color="#B45309" />
                      <span style={{ fontSize: 14, fontWeight: 600, color: "#1F2128" }}>询价比价</span>
                      <span style={{ fontSize: 11.5, fontWeight: 600, padding: "1px 8px", borderRadius: 999, background: "#FEF3C7", color: "#B45309" }}>
                        {rfqCount} 家
                      </span>
                    </div>
                    <Link to="/crm?mod=procurement&sub=rfqsTable" onClick={onClose} style={{ fontSize: 12, color: "#4B57E8", textDecoration: "none", fontWeight: 500 }}>
                      比价总表 ↗
                    </Link>
                  </div>
                  <div>
                    {data!.rfqs.map((r, idx) => {
                      const st = RFQ_STATUS_CN[r.status] ?? RFQ_STATUS_CN.asking;
                      return (
                        <div
                          key={r.id}
                          style={{
                            padding: "12px 18px",
                            borderTop: idx > 0 ? "1px solid #F3F4F6" : undefined,
                            display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 14,
                            opacity: r.status === "dropped" ? 0.6 : 1,
                          }}
                        >
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <span style={{ fontSize: 13.5, fontWeight: 600, color: "#1F2128" }}>{r.supplierName}</span>
                              <span style={{ fontSize: 11, padding: "1px 8px", borderRadius: 999, background: st.bg, color: st.color, fontWeight: 600 }}>{st.zh}</span>
                            </div>
                            <div style={{ fontSize: 12.5, color: "#4B5563", marginTop: 3 }}>{r.item}</div>
                            {r.memo && <div style={{ fontSize: 11.5, color: "#8B919A", marginTop: 4, lineHeight: 1.45 }}>{r.memo}</div>}
                          </div>
                          <div style={{ textAlign: "right", flexShrink: 0 }}>
                            <div className="font-dot" style={{ fontSize: 15, color: r.priceCny ? "#1F2128" : "#9CA3AF" }}>
                              {r.priceCny ? formatAmount(r.priceCny, r.currency) : "待报价"}
                            </div>
                            {r.deliveryDays != null && <div style={{ fontSize: 11, color: "#8B919A", marginTop: 2 }}>{r.deliveryDays} 天交付</div>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* 3. 关联合同与报价文件 */}
              {showDocs && (
                <section style={cardStyle}>
                  <div style={cardHeaderStyle}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <FileText size={15} color="#138A53" />
                      <span style={{ fontSize: 14, fontWeight: 600, color: "#1F2128" }}>关联合同与报价文件</span>
                      <span style={{ fontSize: 11.5, fontWeight: 600, padding: "1px 8px", borderRadius: 999, background: "#F3F4F6", color: "#4B5563" }}>{docCount}</span>
                    </div>
                    <Link to="/crm?mod=contracts" onClick={onClose} style={{ fontSize: 12, color: "#4B57E8", textDecoration: "none", fontWeight: 500 }}>
                      合同台账 ↗
                    </Link>
                  </div>
                  <div>
                    {data!.docs.map((d, idx) => {
                      const st = DOC_SIGN_STATUS_META[(d.signStatus as DocSignStatus) || "draft"] ?? DOC_SIGN_STATUS_META.draft;
                      return (
                        <div
                          key={d.id}
                          style={{
                            padding: "11px 18px",
                            borderTop: idx > 0 ? "1px solid #F3F4F6" : undefined,
                            display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
                          }}
                        >
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 500, color: "#1F2128", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={d.title}>
                              {d.title}
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 3, fontSize: 11.5, color: "#6F767E" }}>
                              <span>{d.subjectName}</span>
                              <span>·</span>
                              <span style={{ color: st.color, fontWeight: 600 }}>{st.zh}</span>
                            </div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                            {d.url && (
                              <a href={d.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11.5, padding: "3px 9px", borderRadius: 999, background: "#E7F7EF", color: "#138A53", fontWeight: 600, textDecoration: "none" }}>
                                云盘 ↗
                              </a>
                            )}
                            {d.threadUrl && (
                              <a href={d.threadUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11.5, padding: "3px 9px", borderRadius: 999, background: "#EEF2FF", color: "#4B57E8", fontWeight: 600, textDecoration: "none" }}>
                                邮箱 ↗
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* 4. 关联付款节点 */}
              {showPays && (
                <section style={cardStyle}>
                  <div style={cardHeaderStyle}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <Wallet size={15} color="#0284C7" />
                      <span style={{ fontSize: 14, fontWeight: 600, color: "#1F2128" }}>关联付款节点</span>
                      <span style={{ fontSize: 11.5, fontWeight: 600, padding: "1px 8px", borderRadius: 999, background: "#F3F4F6", color: "#4B5563" }}>{payCount}</span>
                    </div>
                  </div>
                  <div>
                    {data!.payments.map((p, idx) => {
                      const pm = PAYMENT_PAID_META[p.paidStatus] ?? PAYMENT_PAID_META.pending;
                      return (
                        <div
                          key={p.id}
                          style={{
                            padding: "11px 18px",
                            borderTop: idx > 0 ? "1px solid #F3F4F6" : undefined,
                            display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
                          }}
                        >
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 500, color: "#1F2128" }}>{p.subjectName} · {p.title}</div>
                            {p.dueCondition && <div style={{ fontSize: 11.5, color: "#6F767E", marginTop: 2 }}>{p.dueCondition}</div>}
                          </div>
                          <div style={{ textAlign: "right", flexShrink: 0, display: "flex", alignItems: "center", gap: 8 }}>
                            <span className="font-dot" style={{ fontSize: 14, color: "#1F2128" }}>{formatAmount(p.amount, p.currency)}</span>
                            <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: "#F5F6F8", color: pm.color, fontWeight: 600 }}>{pm.zh}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* 5. 法规申报 */}
              {showComp && (
                <section style={cardStyle}>
                  <div style={cardHeaderStyle}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <ShieldCheck size={15} color="#7C3AED" />
                      <span style={{ fontSize: 14, fontWeight: 600, color: "#1F2128" }}>法规申报卷宗</span>
                    </div>
                    <Link to="/crm?mod=compliance" onClick={onClose} style={{ fontSize: 12, color: "#4B57E8", textDecoration: "none", fontWeight: 500 }}>
                      去法规申报页 ↗
                    </Link>
                  </div>
                  <div>
                    {data!.compliances.map((c, idx) => {
                      const st = COMPLIANCE_STAGE_META[normalizeComplianceStage(c.stage)];
                      return (
                        <div
                          key={c.id}
                          style={{
                            padding: "14px 18px",
                            borderTop: idx > 0 ? "1px solid #F3F4F6" : undefined,
                            borderLeft: "3px solid #7C3AED",
                            display: "flex", flexDirection: "column", gap: 6,
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                            <span style={{ fontSize: 14, fontWeight: 600, color: "#1F2128" }}>{c.title}</span>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <span style={{ fontSize: 11, padding: "2px 9px", borderRadius: 999, background: "#F3EEFF", color: st.color, fontWeight: 600 }}>{st.zh}</span>
                              <span style={{ fontSize: 11.5, color: "#6F767E", fontWeight: 500 }}>{c.materialDone}/{c.materialTotal} 步完成</span>
                            </div>
                          </div>
                          {c.currentStepTitle && (
                            <div style={{ fontSize: 12.5, color: "#4B5563" }}>当前推进：<b style={{ color: "#1F2128" }}>{c.currentStepTitle}</b></div>
                          )}
                          {c.nextDueDate && (
                            <div style={{ fontSize: 12, color: "#B56A00", fontWeight: 600 }}>下一截止节点：{c.nextDueDate}</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* 6. 物流与寄样 */}
              {showSamples && (
                <section style={cardStyle}>
                  <div style={cardHeaderStyle}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <Truck size={15} color="#0D9488" />
                      <span style={{ fontSize: 14, fontWeight: 600, color: "#1F2128" }}>物流与寄样</span>
                      <span style={{ fontSize: 11.5, fontWeight: 600, padding: "1px 8px", borderRadius: 999, background: "#F3F4F6", color: "#4B5563" }}>{sampleCount}</span>
                    </div>
                    <Link to="/crm?mod=business&sub=samples" onClick={onClose} style={{ fontSize: 12, color: "#4B57E8", textDecoration: "none", fontWeight: 500 }}>
                      样品台账 ↗
                    </Link>
                  </div>
                  <div>
                    {data!.samples.map((s, idx) => (
                      <div
                        key={s.id}
                        style={{
                          padding: "11px 18px",
                          borderTop: idx > 0 ? "1px solid #F3F4F6" : undefined,
                          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span style={{ fontSize: 10.5, fontWeight: 600, padding: "1px 7px", borderRadius: 6, background: s.direction === "inbound" ? "#E0F2FE" : "#FEF3C7", color: s.direction === "inbound" ? "#0369A1" : "#B45309" }}>
                              {s.direction === "inbound" ? "收到" : "发出"}
                            </span>
                            <span style={{ fontSize: 13, fontWeight: 500, color: "#1F2128" }}>{s.product}</span>
                          </div>
                          <div style={{ fontSize: 11.5, color: "#6F767E", marginTop: 3 }}>
                            {[s.supplierName, s.batchNo, s.trackingNo].filter(Boolean).join(" · ") || "无物流单号"}
                          </div>
                        </div>
                        <span style={{ fontSize: 11.5, padding: "2px 9px", borderRadius: 999, background: "#E7F7EF", color: "#0D9488", fontWeight: 600, flexShrink: 0 }}>
                          {SAMPLE_STATUS_CN[s.status] ?? s.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
              {/* 7. 关联研究报告 */}
              {showReports && (
                <section style={cardStyle}>
                  <div style={cardHeaderStyle}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <BookOpen size={15} color="#4B57E8" />
                      <span style={{ fontSize: 14, fontWeight: 600, color: "#1F2128" }}>关联研究报告</span>
                      <span style={{ fontSize: 11.5, fontWeight: 600, padding: "1px 8px", borderRadius: 999, background: "#F3F4F6", color: "#4B5563" }}>{reportCount}</span>
                    </div>
                    <Link to="/crm?mod=intel&sub=researchReports" onClick={onClose} style={{ fontSize: 12, color: "#4B57E8", textDecoration: "none", fontWeight: 500 }}>
                      研究报告库 ↗
                    </Link>
                  </div>
                  <div>
                    {data!.reports.map((rp, idx) => (
                      <div key={rp.id} style={{ padding: "11px 18px", borderTop: idx > 0 ? "1px solid #F3F4F6" : undefined, display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 500, color: "#1F2128" }}>{rp.title}</div>
                          {rp.summary && <div style={{ fontSize: 11.5, color: "#6F767E", marginTop: 3, lineHeight: 1.45 }}>{rp.summary}</div>}
                        </div>
                        {rp.driveUrl && (
                          <a href={rp.driveUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11.5, padding: "3px 9px", borderRadius: 999, background: "#EEF2FF", color: "#4B57E8", fontWeight: 600, textDecoration: "none", flexShrink: 0 }}>
                            云盘 ↗
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>

      <style>{`
        .wb-mol-drawer {
          width: min(720px, 96vw);
          height: 100%;
          background: #F6F7FA;
          box-shadow: -16px 0 48px rgba(15, 23, 42, 0.14);
          display: flex;
          flex-direction: column;
          animation: wb-mol-slide 0.22s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        @keyframes wb-mol-slide {
          from { transform: translateX(36px); opacity: 0.6; }
          to { transform: translateX(0); opacity: 1; }
        }
      `}</style>
    </div>,
    document.body,
  );
}
