import { useMemo, useState } from "react";
import { trpc } from "@/providers/trpc";

type RfqStatus = "asking" | "comparing" | "chosen" | "dropped";

const STATUS_META: Record<RfqStatus, { zh: string; bg: string; color: string }> = {
  asking: { zh: "询价中", bg: "#EEF2FF", color: "#4B57E8" },
  comparing: { zh: "比价中", bg: "#FEF3C7", color: "#B45309" },
  chosen: { zh: "已定标", bg: "#E7F7EF", color: "#138A53" },
  dropped: { zh: "已淘汰", bg: "#F3F4F6", color: "#6B7280" },
};

const nf = new Intl.NumberFormat("zh-CN");
const fmtMoney = (v: string | null) => {
  if (!v) return "待报价";
  const n = Number(v);
  return Number.isFinite(n) ? `¥${nf.format(Math.round(n))}` : v;
};

export function RfqsPage({ isAdmin }: { isAdmin: boolean }) {
  const utils = trpc.useUtils();
  const { data: rows = [], isLoading } = trpc.crm.rfq.listAll.useQuery();
  const { data: suppliers = [] } = trpc.crm.supplier.list.useQuery();

  const [statusFilter, setStatusFilter] = useState<"all" | RfqStatus>("all");
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);

  const [supplierId, setSupplierId] = useState("");
  const [item, setItem] = useState("");
  const [qty, setQty] = useState("");
  const [priceCny, setPriceCny] = useState("");
  const [deliveryDays, setDeliveryDays] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [status, setStatus] = useState<RfqStatus>("asking");
  const [memo, setMemo] = useState("");

  const invalidate = () => {
    void utils.crm.rfq.listAll.invalidate();
    void utils.crm.rfq.list.invalidate();
    void utils.ai.briefing.invalidate();
  };

  const create = trpc.crm.rfq.create.useMutation({
    onSuccess: () => {
      invalidate();
      setItem("");
      setQty("");
      setPriceCny("");
      setDeliveryDays("");
      setValidUntil("");
      setMemo("");
      setShowAdd(false);
    },
  });
  const update = trpc.crm.rfq.update.useMutation({ onSuccess: invalidate });
  const remove = trpc.crm.rfq.remove.useMutation({ onSuccess: invalidate });

  const counts = useMemo(() => {
    const c = { all: rows.length, asking: 0, comparing: 0, chosen: 0, dropped: 0 };
    for (const r of rows) {
      if (r.status in c) c[r.status as RfqStatus] += 1;
    }
    return c;
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!q) return true;
      return `${r.supplierName} ${r.item} ${r.qty ?? ""} ${r.memo ?? ""}`.toLowerCase().includes(q);
    });
  }, [rows, statusFilter, search]);

  const submitCreate = () => {
    const sid = Number(supplierId);
    if (!sid || !item.trim()) return;
    const price = priceCny.trim() ? Number(priceCny) : undefined;
    const days = deliveryDays.trim() ? Number(deliveryDays) : undefined;
    create.mutate({
      supplierId: sid,
      item: item.trim(),
      qty: qty.trim() || undefined,
      priceCny: Number.isFinite(price) ? price : undefined,
      deliveryDays: Number.isFinite(days) ? Math.round(days!) : undefined,
      validUntil: /^\d{4}-\d{2}-\d{2}$/.test(validUntil.trim()) ? validUntil.trim() : undefined,
      status,
      memo: memo.trim() || undefined,
    });
  };

  const pill = (on: boolean): React.CSSProperties => ({
    padding: "5px 12px",
    borderRadius: 999,
    border: "1px solid " + (on ? "#1F2128" : "#E5E7EB"),
    background: on ? "#1F2128" : "#FFFFFF",
    color: on ? "#FFFFFF" : "#4B5563",
    fontSize: 12,
    fontWeight: on ? 600 : 500,
    cursor: "pointer",
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="ncard wb-card-pad" style={{ gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: "#1F2128" }}>询价比价台账 (RFQ)</div>
            <div style={{ fontSize: 12, color: "#6F767E", marginTop: 2 }}>
              同一检测 / 工艺 / 采购项目横向对比多家 CRO/CMO 报价、周期与报价单附件
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索供应商 / 分子 / 项目…"
              style={{
                padding: "6px 12px", borderRadius: 10, border: "1px solid #E5E7EB",
                fontSize: 12.5, minWidth: 200, background: "#FFFFFF",
              }}
            />
            <button
              type="button"
              className="nbtn"
              style={{ background: "#1F2128", color: "#FFFFFF", borderColor: "#1F2128", fontWeight: 600 }}
              onClick={() => setShowAdd((v) => !v)}
            >
              {showAdd ? "收起表单" : "＋ 新增询价"}
            </button>
          </div>
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button style={pill(statusFilter === "all")} onClick={() => setStatusFilter("all")}>全部 ({counts.all})</button>
          <button style={pill(statusFilter === "asking")} onClick={() => setStatusFilter("asking")}>询价中 ({counts.asking})</button>
          <button style={pill(statusFilter === "comparing")} onClick={() => setStatusFilter("comparing")}>比价中 ({counts.comparing})</button>
          <button style={pill(statusFilter === "chosen")} onClick={() => setStatusFilter("chosen")}>已定标 ({counts.chosen})</button>
          <button style={pill(statusFilter === "dropped")} onClick={() => setStatusFilter("dropped")}>已淘汰 ({counts.dropped})</button>
        </div>

        {showAdd && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8, padding: 12, borderRadius: 12, background: "#F8F9FB", border: "1px solid #ECEEF2" }}>
            <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} style={{ padding: "7px 9px", borderRadius: 8, border: "1px solid #E5E7EB", fontSize: 12.5, background: "#FFFFFF" }}>
              <option value="">选择供应商 *</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <input value={item} onChange={(e) => setItem(e.target.value)} placeholder="询价项目（如 rhOPN A区检测）*" style={{ padding: "7px 9px", borderRadius: 8, border: "1px solid #E5E7EB", fontSize: 12.5, background: "#FFFFFF" }} />
            <input value={qty} onChange={(e) => setQty(e.target.value)} placeholder="范围/数量（如 A/B/C三区）" style={{ padding: "7px 9px", borderRadius: 8, border: "1px solid #E5E7EB", fontSize: 12.5, background: "#FFFFFF" }} />
            <input value={priceCny} onChange={(e) => setPriceCny(e.target.value)} placeholder="报价 CNY（留空=待报价）" type="number" style={{ padding: "7px 9px", borderRadius: 8, border: "1px solid #E5E7EB", fontSize: 12.5, background: "#FFFFFF" }} />
            <input value={deliveryDays} onChange={(e) => setDeliveryDays(e.target.value)} placeholder="交付周期（天）" type="number" style={{ padding: "7px 9px", borderRadius: 8, border: "1px solid #E5E7EB", fontSize: 12.5, background: "#FFFFFF" }} />
            <input value={validUntil} onChange={(e) => setValidUntil(e.target.value)} placeholder="有效期 YYYY-MM-DD" style={{ padding: "7px 9px", borderRadius: 8, border: "1px solid #E5E7EB", fontSize: 12.5, background: "#FFFFFF" }} />
            <select value={status} onChange={(e) => setStatus(e.target.value as RfqStatus)} style={{ padding: "7px 9px", borderRadius: 8, border: "1px solid #E5E7EB", fontSize: 12.5, background: "#FFFFFF" }}>
              <option value="asking">询价中</option>
              <option value="comparing">比价中</option>
              <option value="chosen">已定标</option>
              <option value="dropped">已淘汰</option>
            </select>
            <input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="技术反馈 / 备注" style={{ padding: "7px 9px", borderRadius: 8, border: "1px solid #E5E7EB", fontSize: 12.5, background: "#FFFFFF" }} />
            <button
              type="button"
              onClick={submitCreate}
              disabled={!supplierId || !item.trim() || create.isPending}
              style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "#4B57E8", color: "#FFFFFF", fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}
            >
              {create.isPending ? "保存中…" : "保存询价"}
            </button>
          </div>
        )}
      </div>

      <div className="ncard wb-card-pad" style={{ padding: 0, overflowX: "auto" }}>
        {isLoading ? (
          <div style={{ padding: 28, textAlign: "center", fontSize: 13, color: "#9CA3AF" }}>正在加载询价比价台账…</div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: 28, textAlign: "center", fontSize: 13, color: "#9CA3AF" }}>暂无匹配的询价记录</div>
        ) : (
          <>
          <table className="wb-rfq-desktop" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid #ECEEF2", textAlign: "left", color: "#6F767E", fontSize: 12 }}>
                <th style={{ padding: "11px 14px", fontWeight: 600 }}>供应商</th>
                <th style={{ padding: "11px 14px", fontWeight: 600 }}>询价项目与范围</th>
                <th style={{ padding: "11px 14px", fontWeight: 600, textAlign: "right" }}>报价金额</th>
                <th style={{ padding: "11px 14px", fontWeight: 600 }}>周期 / 有效期</th>
                <th style={{ padding: "11px 14px", fontWeight: 600 }}>状态</th>
                <th style={{ padding: "11px 14px", fontWeight: 600 }}>报价单附件</th>
                <th style={{ padding: "11px 14px", fontWeight: 600 }}>技术评估与备注</th>
                {isAdmin && <th style={{ padding: "11px 10px", width: 40 }} />}
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const st = STATUS_META[(r.status as RfqStatus) ?? "asking"] ?? STATUS_META.asking;
                return (
                  <tr key={r.id} style={{ borderBottom: "1px solid #F3F4F6", opacity: r.status === "dropped" ? 0.65 : 1 }}>
                    <td style={{ padding: "12px 14px", fontWeight: 600, color: "#1F2128", whiteSpace: "nowrap" }}>
                      {r.supplierName}
                    </td>
                    <td style={{ padding: "12px 14px", minWidth: 200 }}>
                      <div style={{ fontWeight: 500, color: "#1F2128" }}>{r.item}</div>
                      {r.qty && <div style={{ fontSize: 11.5, color: "#6F767E", marginTop: 2 }}>{r.qty}</div>}
                    </td>
                    <td className="font-dot" style={{ padding: "12px 14px", textAlign: "right", whiteSpace: "nowrap", fontSize: 14, color: r.priceCny ? "#1F2128" : "#9CA3AF" }}>
                      {fmtMoney(r.priceCny)}
                    </td>
                    <td style={{ padding: "12px 14px", whiteSpace: "nowrap", fontSize: 12, color: "#4B5563" }}>
                      <div>{r.deliveryDays != null ? `${r.deliveryDays} 天` : "周期未定"}</div>
                      {r.validUntil && <div style={{ fontSize: 11, color: "#9CA3AF" }}>效期至 {r.validUntil}</div>}
                    </td>
                    <td style={{ padding: "12px 14px", whiteSpace: "nowrap" }}>
                      <select
                        value={r.status}
                        onChange={(e) => update.mutate({ id: r.id, patch: { status: e.target.value as RfqStatus } })}
                        style={{
                          padding: "4px 8px", borderRadius: 999, border: "none", fontSize: 12, fontWeight: 600,
                          background: st.bg, color: st.color, cursor: "pointer",
                        }}
                      >
                        <option value="asking">询价中</option>
                        <option value="comparing">比价中</option>
                        <option value="chosen">已定标</option>
                        <option value="dropped">已淘汰</option>
                      </select>
                    </td>
                    <td style={{ padding: "12px 14px", minWidth: 130 }}>
                      {r.quoteDocs.length > 0 ? (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                          {r.quoteDocs.map((d) =>
                            d.url ? (
                              <a
                                key={d.id}
                                href={d.url}
                                target="_blank"
                                rel="noreferrer"
                                title={d.title}
                                style={{ fontSize: 11.5, padding: "2px 8px", borderRadius: 999, background: "#EEF2FF", color: "#4B57E8", textDecoration: "none", fontWeight: 500 }}
                              >
                                报价单 ↗
                              </a>
                            ) : (
                              <span key={d.id} style={{ fontSize: 11.5, color: "#6F767E" }}>{d.title}</span>
                            ),
                          )}
                        </div>
                      ) : (
                        <span style={{ fontSize: 12, color: "#9CA3AF" }}>—</span>
                      )}
                    </td>
                    <td style={{ padding: "12px 14px", fontSize: 12, color: "#4B5563", maxWidth: 320 }}>
                      {r.memo || <span style={{ color: "#9CA3AF" }}>—</span>}
                    </td>
                    {isAdmin && (
                      <td style={{ padding: "12px 10px", textAlign: "center" }}>
                        <button
                          type="button"
                          title="删除询价"
                          onClick={() => { if (window.confirm(`确认删除「${r.supplierName} - ${r.item}」？`)) remove.mutate({ id: r.id }); }}
                          style={{ border: "none", background: "transparent", color: "#9CA3AF", cursor: "pointer", fontSize: 15 }}
                        >
                          ×
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="wb-rfq-mobile">
            {filtered.map((r, idx) => {
              const st = STATUS_META[(r.status as RfqStatus) ?? "asking"] ?? STATUS_META.asking;
              return (
                <div
                  key={`m-${r.id}`}
                  style={{
                    padding: "13px 14px",
                    borderTop: idx > 0 ? "1px solid #F1F2F4" : undefined,
                    display: "flex", flexDirection: "column", gap: 6,
                    opacity: r.status === "dropped" ? 0.65 : 1,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
                    <span style={{ fontSize: 13.5, fontWeight: 700, color: "#1F2128" }}>{r.supplierName}</span>
                    <span className="font-dot" style={{ fontSize: 14, fontWeight: 700, color: r.priceCny ? "#1F2128" : "#9CA3AF", flexShrink: 0 }}>
                      {fmtMoney(r.priceCny)}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, fontWeight: 500, color: "#374151", lineHeight: 1.45 }}>{r.item}</div>
                  {r.qty && <div style={{ fontSize: 11.5, color: "#6F767E" }}>{r.qty}</div>}
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
                    <select
                      value={r.status}
                      onChange={(e) => update.mutate({ id: r.id, patch: { status: e.target.value as RfqStatus } })}
                      style={{
                        padding: "3px 8px", borderRadius: 999, border: "none", fontSize: 11.5, fontWeight: 600,
                        background: st.bg, color: st.color, cursor: "pointer",
                      }}
                    >
                      <option value="asking">询价中</option>
                      <option value="comparing">比价中</option>
                      <option value="chosen">已定标</option>
                      <option value="dropped">已淘汰</option>
                    </select>
                    <span style={{ fontSize: 11.5, color: "#6F767E" }}>
                      {r.deliveryDays != null ? `${r.deliveryDays}天` : "周期未定"}
                      {r.validUntil ? ` · 效期至 ${r.validUntil}` : ""}
                    </span>
                    {r.quoteDocs.map((d) =>
                      d.url ? (
                        <a
                          key={d.id}
                          href={d.url}
                          target="_blank"
                          rel="noreferrer"
                          style={{ fontSize: 11.5, padding: "2px 8px", borderRadius: 999, background: "#EEF2FF", color: "#4B57E8", textDecoration: "none", fontWeight: 600 }}
                        >
                          报价单 ↗
                        </a>
                      ) : null,
                    )}
                    {isAdmin && (
                      <button
                        type="button"
                        title="删除询价"
                        onClick={() => { if (window.confirm(`确认删除「${r.supplierName} - ${r.item}」？`)) remove.mutate({ id: r.id }); }}
                        style={{ marginLeft: "auto", border: "none", background: "transparent", color: "#9CA3AF", cursor: "pointer", fontSize: 15 }}
                      >
                        ×
                      </button>
                    )}
                  </div>
                  {r.memo && <div style={{ fontSize: 11.5, color: "#6B7280", lineHeight: 1.5 }}>{r.memo}</div>}
                </div>
              );
            })}
          </div>
          </>
        )}
      </div>
    </div>
  );
}
