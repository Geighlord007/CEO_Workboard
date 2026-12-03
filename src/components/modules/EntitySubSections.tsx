import { useState } from "react";
import { trpc } from "@/providers/trpc";
import {
  CURRENCIES,
  DOC_SIGN_STATUSES,
  DOC_SIGN_STATUS_META,
  PAYMENT_INVOICE_META,
  PAYMENT_PAID_META,
  formatAmount,
  type CurrencyCode,
  type DocSignStatus,
} from "@contracts/crm";

const DOC_KIND_CN: Record<string, string> = {
  nda: "保密协议(NDA)",
  contract: "合同/MTA/MSA",
  quote: "报价单",
  proposal: "方案",
  coa: "质检COA",
  report: "报告",
  qualification: "资质证明",
  caseStudy: "案例",
  other: "其他",
};

/** 协议与文件流转区：可挂进 商机 / 客户 / 供应商 / 合规 抽屉 */
export function DocsSection({
  subjectType,
  subjectId,
  isAdmin,
}: {
  subjectType: "account" | "opportunity" | "supplier" | "compliance";
  subjectId: number;
  isAdmin: boolean;
}) {
  const utils = trpc.useUtils();
  const { data: items = [] } = trpc.crm.doc.list.useQuery({ subjectType, subjectId });
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("contract");
  const [signStatus, setSignStatus] = useState<DocSignStatus>("draft");
  const [expiresAt, setExpiresAt] = useState("");
  const [url, setUrl] = useState("");
  const [threadUrl, setThreadUrl] = useState("");
  const [editing, setEditing] = useState<null | { id: number; url: string; threadUrl: string; expiresAt: string }>(null);

  const refresh = () => {
    void utils.crm.doc.list.invalidate({ subjectType, subjectId });
    void utils.crm.doc.listAll.invalidate();
    void utils.ai.briefing.invalidate();
  };
  const create = trpc.crm.doc.create.useMutation({
    onSuccess: () => {
      refresh();
      setTitle(""); setExpiresAt(""); setUrl(""); setThreadUrl(""); setAdding(false);
    },
  });
  const update = trpc.crm.doc.update.useMutation({ onSuccess: refresh });
  const remove = trpc.crm.doc.remove.useMutation({ onSuccess: refresh });

  return (
    <section style={{ borderTop: "1px solid #F1F2F4", paddingTop: 12, marginTop: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: "#1F2128" }}>协议与合同归档 ({items.length})</span>
        <button className="nbtn" style={{ fontSize: 11, padding: "3px 9px" }} onClick={() => setAdding((v) => !v)}>
          {adding ? "收起" : "＋ 挂接合同/文件"}
        </button>
      </div>
      {adding && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: 10, borderRadius: 10, background: "#F5F6F8", marginBottom: 8 }}>
          <input className="ninput" style={{ flex: 2, minWidth: 160, background: "#fff" }} placeholder="合同/文件名（如：美安康服务合同 V2）*" value={title} onChange={(e) => setTitle(e.target.value)} />
          <select className="nselect" style={{ width: 125, background: "#fff" }} value={kind} onChange={(e) => setKind(e.target.value)}>
            {Object.entries(DOC_KIND_CN).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className="nselect" style={{ width: 115, background: "#fff" }} value={signStatus} onChange={(e) => setSignStatus(e.target.value as DocSignStatus)}>
            {DOC_SIGN_STATUSES.map((s) => <option key={s} value={s}>{DOC_SIGN_STATUS_META[s].zh}</option>)}
          </select>
          <input type="date" className="ninput" style={{ width: 132, background: "#fff" }} title="到期日（可选）" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
          <input className="ninput" style={{ flex: 1, minWidth: 180, background: "#fff" }} placeholder="云盘归档链接（Google Drive，缺失将自动提醒补档）" value={url} onChange={(e) => setUrl(e.target.value)} />
          <input className="ninput" style={{ flex: 1, minWidth: 180, background: "#fff" }} placeholder="邮箱合同原链接（Gmail 线程 URL）" value={threadUrl} onChange={(e) => setThreadUrl(e.target.value)} />
          <button
            className="nbtn nbtn-accent"
            disabled={!title.trim() || create.isPending}
            onClick={() => create.mutate({ subjectType, subjectId, kind: kind as never, title: title.trim(), signStatus, expiresAt: expiresAt || null, url: url.trim() || null, threadUrl: threadUrl.trim() || null })}
          >
            保存
          </button>
        </div>
      )}
      {items.length === 0 ? (
        <div style={{ fontSize: 12, color: "#8B919A" }}>暂无挂接合同或文件（合同/NDA 未贴云盘链接时将自动进首页与 Slack 补档提醒）</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {items.map((d) => {
            const st = (d.signStatus as DocSignStatus | null) ?? "draft";
            const meta = DOC_SIGN_STATUS_META[st] ?? DOC_SIGN_STATUS_META.draft;
            const needArchive = (d.kind === "contract" || d.kind === "nda") && st !== "expired" && !d.url?.trim();
            const isEdit = editing?.id === d.id;
            return (
              <div key={d.id} style={{ display: "flex", flexDirection: "column", gap: 6, padding: "7px 10px", borderRadius: 10, background: needArchive ? "#FEF4E6" : "#F8F9FB", fontSize: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 500, color: "#1F2128" }}>{d.title}</span>
                  <span style={{ fontSize: 11, color: "#6F767E" }}>{DOC_KIND_CN[d.kind ?? "other"] ?? d.kind} · v{d.version}</span>
                  <select
                    className="nselect"
                    style={{ width: 108, fontSize: 11, padding: "2px 6px", color: meta.color, background: "#fff" }}
                    value={st}
                    onChange={(e) => update.mutate({ id: d.id, patch: { signStatus: e.target.value as DocSignStatus } })}
                  >
                    {DOC_SIGN_STATUSES.map((s) => <option key={s} value={s}>{DOC_SIGN_STATUS_META[s].zh}</option>)}
                  </select>
                  {d.expiresAt && <span style={{ fontSize: 11, color: "#6F767E" }}>到期 {d.expiresAt}</span>}
                  {d.url ? (
                    <a href={d.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: "#138A53", fontWeight: 600 }}>云盘归档 ↗</a>
                  ) : needArchive ? (
                    <span style={{ fontSize: 11, color: "#B56A00", fontWeight: 600 }}>⚠ 待补云盘归档</span>
                  ) : null}
                  {d.threadUrl && <a href={d.threadUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: "#4B57E8", fontWeight: 500 }}>邮箱原件 ↗</a>}
                  <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 4 }}>
                    <button
                      className="nbtn"
                      style={{ fontSize: 11, padding: "2px 7px", background: "#fff" }}
                      onClick={() => setEditing(isEdit ? null : { id: d.id, url: d.url ?? "", threadUrl: d.threadUrl ?? "", expiresAt: d.expiresAt ?? "" })}
                    >
                      {isEdit ? "收起" : needArchive ? "补云盘链接" : "✎ 链接"}
                    </button>
                    {isAdmin && (
                      <button className="nicon" style={{ color: "#D64545" }} title="删除" onClick={() => remove.mutate({ id: d.id })}>×</button>
                    )}
                  </div>
                </div>
                {isEdit && editing && (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 125px auto", gap: 6, paddingTop: 6, borderTop: "1px dashed #E5E7EB" }}>
                    <input className="ninput" style={{ fontSize: 11.5, background: "#fff" }} placeholder="云盘归档链接（Google Drive）" value={editing.url} onChange={(e) => setEditing({ ...editing, url: e.target.value })} />
                    <input className="ninput" style={{ fontSize: 11.5, background: "#fff" }} placeholder="邮箱合同原链接（Gmail）" value={editing.threadUrl} onChange={(e) => setEditing({ ...editing, threadUrl: e.target.value })} />
                    <input type="date" className="ninput" style={{ fontSize: 11.5, background: "#fff" }} value={editing.expiresAt} onChange={(e) => setEditing({ ...editing, expiresAt: e.target.value })} />
                    <button className="nbtn nbtn-accent" style={{ fontSize: 11 }} onClick={() => {
                      update.mutate({ id: editing.id, patch: { url: editing.url.trim() || null, threadUrl: editing.threadUrl.trim() || null, expiresAt: editing.expiresAt || null } });
                      setEditing(null);
                    }}>保存</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** 多币种付款与开票节点区：可挂进 商机 / 供应商 / 客户 抽屉 */
export function PaymentMilestonesSection({
  subjectType,
  subjectId,
  defaultCurrency = "CNY",
  isAdmin,
}: {
  subjectType: "supplier" | "opportunity" | "account";
  subjectId: number;
  defaultCurrency?: string | null;
  isAdmin: boolean;
}) {
  const utils = trpc.useUtils();
  const { data: items = [] } = trpc.crm.payment.list.useQuery({ subjectType, subjectId });
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>((defaultCurrency as CurrencyCode) || "CNY");
  const [dueCondition, setDueCondition] = useState("");
  const [dueDate, setDueDate] = useState("");

  const refresh = () => {
    void utils.crm.payment.list.invalidate({ subjectType, subjectId });
    void utils.ai.briefing.invalidate();
  };
  const create = trpc.crm.payment.create.useMutation({
    onSuccess: () => {
      refresh();
      setTitle(""); setAmount(""); setDueCondition(""); setDueDate(""); setAdding(false);
    },
  });
  const update = trpc.crm.payment.update.useMutation({ onSuccess: refresh });
  const remove = trpc.crm.payment.remove.useMutation({ onSuccess: refresh });

  return (
    <section style={{ borderTop: "1px solid #F1F2F4", paddingTop: 12, marginTop: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: "#1F2128" }}>付款与开票节点 ({items.length})</span>
        <button className="nbtn" style={{ fontSize: 11, padding: "3px 9px" }} onClick={() => setAdding((v) => !v)}>
          {adding ? "收起" : "＋ 新增付款节点"}
        </button>
      </div>
      {adding && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: 10, borderRadius: 10, background: "#F5F6F8", marginBottom: 8 }}>
          <input className="ninput" style={{ flex: 2, minWidth: 140, background: "#fff" }} placeholder="节点名（如：首笔款 30%）*" value={title} onChange={(e) => setTitle(e.target.value)} />
          <input type="number" min={0} className="ninput" style={{ width: 105, background: "#fff" }} placeholder="金额" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <select className="nselect" style={{ width: 78, background: "#fff" }} value={currency} onChange={(e) => setCurrency(e.target.value as CurrencyCode)}>
            {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <input className="ninput" style={{ flex: 1, minWidth: 120, background: "#fff" }} placeholder="触发条件（如：双签后）" value={dueCondition} onChange={(e) => setDueCondition(e.target.value)} />
          <input type="date" className="ninput" style={{ width: 132, background: "#fff" }} title="预计打款日" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          <button
            className="nbtn nbtn-accent"
            disabled={!title.trim() || create.isPending}
            onClick={() => create.mutate({ subjectType, subjectId, title: title.trim(), amount: amount ? Number(amount) : null, currency, dueCondition: dueCondition.trim() || null, dueDate: dueDate || null })}
          >
            保存
          </button>
        </div>
      )}
      {items.length === 0 ? (
        <div style={{ fontSize: 12, color: "#8B919A" }}>暂无付款节点记录</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {items.map((p) => {
            const pMeta = PAYMENT_PAID_META[p.paidStatus] ?? PAYMENT_PAID_META.pending;
            return (
              <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "7px 10px", borderRadius: 10, background: "#F8F9FB", fontSize: 12 }}>
                <span style={{ fontWeight: 500, color: "#1F2128" }}>{p.title}</span>
                <span className="tabular-nums" style={{ fontWeight: 600 }}>{formatAmount(p.amount, p.currency)}</span>
                {p.dueCondition && <span style={{ fontSize: 11, color: "#6F767E" }}>{p.dueCondition}</span>}
                {p.dueDate && <span style={{ fontSize: 11, color: "#6F767E" }}>期日 {p.dueDate}</span>}
                <select
                  className="nselect"
                  style={{ width: 92, fontSize: 11, padding: "2px 6px", background: "#fff" }}
                  value={p.invoiceStatus}
                  onChange={(e) => update.mutate({ id: p.id, patch: { invoiceStatus: e.target.value as "none" | "received" | "issued" } })}
                >
                  {Object.entries(PAYMENT_INVOICE_META).map(([k, m]) => <option key={k} value={k}>{m.zh}</option>)}
                </select>
                <select
                  className="nselect"
                  style={{ width: 102, fontSize: 11, padding: "2px 6px", color: pMeta.color, background: "#fff" }}
                  value={p.paidStatus}
                  onChange={(e) => update.mutate({ id: p.id, patch: { paidStatus: e.target.value as "pending" | "sent" | "settled" } })}
                >
                  {Object.entries(PAYMENT_PAID_META).map(([k, m]) => <option key={k} value={k}>{m.zh}</option>)}
                </select>
                {isAdmin && (
                  <button className="nicon" style={{ marginLeft: "auto", color: "#D64545" }} title="删除" onClick={() => remove.mutate({ id: p.id })}>×</button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** 供应商多对接人区（商务 / 财务 / 技术交付），直接挂入 contacts.supplierId */
export function SupplierContactsSection({ supplierId, isAdmin }: { supplierId: number; isAdmin: boolean }) {
  const utils = trpc.useUtils();
  const { data: allContacts = [] } = trpc.crm.contact.list.useQuery();
  const items = allContacts.filter((c) => c.supplierId === supplierId);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  const refresh = () => void utils.crm.contact.list.invalidate();
  const create = trpc.crm.contact.create.useMutation({
    onSuccess: () => {
      refresh();
      setName(""); setTitle(""); setEmail(""); setPhone(""); setAdding(false);
    },
  });
  const remove = trpc.crm.contact.remove.useMutation({ onSuccess: refresh });

  return (
    <section style={{ borderTop: "1px solid #F1F2F4", paddingTop: 12, marginTop: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: "#1F2128" }}>对接人团队（商务 / 财务 / 交付）({items.length})</span>
        {isAdmin && (
          <button className="nbtn" style={{ fontSize: 11, padding: "3px 9px" }} onClick={() => setAdding((v) => !v)}>
            {adding ? "收起" : "＋ 添加对接人"}
          </button>
        )}
      </div>
      {adding && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: 10, borderRadius: 10, background: "#F5F6F8", marginBottom: 8 }}>
          <input className="ninput" style={{ flex: 1, minWidth: 110, background: "#fff" }} placeholder="姓名 *" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="ninput" style={{ flex: 1, minWidth: 110, background: "#fff" }} placeholder="职责（商务/财务/交付）" value={title} onChange={(e) => setTitle(e.target.value)} />
          <input className="ninput" style={{ flex: 1.5, minWidth: 160, background: "#fff" }} placeholder="邮箱" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className="ninput" style={{ flex: 1, minWidth: 110, background: "#fff" }} placeholder="电话/微信" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <button
            className="nbtn nbtn-accent"
            disabled={!name.trim() || create.isPending}
            onClick={() => create.mutate({ supplierId, name: name.trim(), title: title.trim() || null, email: email.trim() || null, phone: phone.trim() || null })}
          >
            保存
          </button>
        </div>
      )}
      {items.length === 0 ? (
        <div style={{ fontSize: 12, color: "#8B919A" }}>暂无额外对接人（可录入商务、财务、项目交付多位联系人）</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {items.map((c) => (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "7px 10px", borderRadius: 10, background: "#F8F9FB", fontSize: 12 }}>
              <span style={{ fontWeight: 500, color: "#1F2128" }}>{c.name}</span>
              {c.title && <span style={{ fontSize: 11, color: "#6F767E" }}>{c.title}</span>}
              {c.email && <a href={`mailto:${c.email}`} style={{ fontSize: 11, color: "#4B57E8" }}>{c.email}</a>}
              {(c.phone || c.wechat) && <span style={{ fontSize: 11, color: "#6F767E" }}>{c.phone || c.wechat}</span>}
              {isAdmin && (
                <button className="nicon" style={{ marginLeft: "auto", color: "#D64545" }} title="删除" onClick={() => remove.mutate({ id: c.id })}>×</button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
