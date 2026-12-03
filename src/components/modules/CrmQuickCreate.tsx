import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { trpc } from "@/providers/trpc";
import { useLocale } from "@/hooks/useLocale";
import { CURRENCIES, OPP_STAGE_META, STAGE_LABELS, WAITING_ON_META, WAITING_ON_VALUES, type CurrencyCode, type WaitingOn } from "@contracts/crm";

function ModalShell({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(15,23,42,0.32)", backdropFilter: "blur(2px)", display: "grid", placeItems: "center", padding: 16 }}
    >
      <div style={{ width: "min(460px, 100%)", background: "#FFFFFF", borderRadius: 18, padding: 20, boxShadow: "0 20px 50px rgba(15,23,42,0.22)", display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: "#1F2128" }}>{title}</span>
          <button className="nicon" onClick={onClose} aria-label="Close">×</button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** 一键新建商机：支持搜索已有客户，输入新客户名时自动同步建档 */
export function NewOpportunityButton({
  accounts,
  onCreated,
}: {
  accounts: { id: number; name: string }[];
  onCreated: () => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [accText, setAccText] = useState("");
  const [title, setTitle] = useState("");
  const [stage, setStage] = useState<keyof typeof OPP_STAGE_META>("identify");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>("CNY");
  const [waitingOn, setWaitingOn] = useState<WaitingOn>("none");
  const [expectedClose, setExpectedClose] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const createAcc = trpc.crm.account.create.useMutation();
  const createOpp = trpc.crm.opportunity.create.useMutation();
  const matched = accounts.find((a) => a.name.toLowerCase() === accText.trim().toLowerCase());
  const busy = createAcc.isPending || createOpp.isPending;

  const submit = async () => {
    const cleanAcc = accText.trim();
    const cleanTitle = title.trim();
    if (!cleanAcc || !cleanTitle || busy) return;
    setErr(null);
    try {
      let accountId = matched?.id;
      if (!accountId) {
        const res = await createAcc.mutateAsync({ name: cleanAcc, relationshipType: "client", kind: "company", stage: "following" });
        accountId = res.id;
      }
      const amt = amount.trim() ? Number(amount.trim()) : null;
      await createOpp.mutateAsync({
        accountId,
        title: cleanTitle,
        stage: stage as never,
        amountCny: amt !== null && Number.isFinite(amt) && amt >= 0 ? amt : null,
        currency,
        waitingOn,
        expectedClose: /^\d{4}-\d{2}-\d{2}$/.test(expectedClose.trim()) ? expectedClose.trim() : null,
      });
      setAccText(""); setTitle(""); setAmount(""); setCurrency("CNY"); setWaitingOn("none"); setExpectedClose(""); setOpen(false);
      onCreated();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <>
      <button className="nbtn nbtn-accent" onClick={() => setOpen(true)}>＋ {t("New Deal", "新建商机")}</button>
      <ModalShell title={t("New Opportunity", "新建商机")} open={open} onClose={() => setOpen(false)}>
        <label style={{ fontSize: 12, color: "#6F767E" }}>
          {t("Client (pick existing or type new name)", "所属客户（可搜已有客户，或直接输新公司名自动建档）")}
          <input list="wb-opp-accounts" className="ninput" style={{ width: "100%", marginTop: 4 }} value={accText} onChange={(e) => setAccText(e.target.value)} placeholder={t("e.g. Inscripta", "例如 Inscripta 或新客户名")} />
          <datalist id="wb-opp-accounts">
            {accounts.map((a) => <option key={a.id} value={a.name} />)}
          </datalist>
          {accText.trim() && !matched && (
            <span style={{ display: "block", marginTop: 3, fontSize: 11, color: "#4B57E8" }}>
              {t(`New client "${accText.trim()}" will be created automatically.`, `未匹配到已有客户，保存时将自动新建客户「${accText.trim()}」并挂接商机`)}
            </span>
          )}
        </label>
        <label style={{ fontSize: 12, color: "#6F767E" }}>
          {t("Deal / Project Title", "商机/项目名称")}
          <input className="ninput" style={{ width: "100%", marginTop: 4 }} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("e.g. Enzyme POC Collaboration", "例如 酶催化中试合作项目")} />
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 84px", gap: 8 }}>
          <label style={{ fontSize: 12, color: "#6F767E" }}>
            {t("Stage", "阶段")}
            <select className="nselect" style={{ width: "100%", marginTop: 4 }} value={stage} onChange={(e) => setStage(e.target.value as keyof typeof OPP_STAGE_META)}>
              {Object.entries(OPP_STAGE_META).map(([k, m]) => <option key={k} value={k}>{m.zh} ({m.en})</option>)}
            </select>
          </label>
          <label style={{ fontSize: 12, color: "#6F767E" }}>
            {t("Amount (optional)", "金额（可选）")}
            <input type="number" min={0} className="ninput" style={{ width: "100%", marginTop: 4 }} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="500000" />
          </label>
          <label style={{ fontSize: 12, color: "#6F767E" }}>
            {t("Currency", "币种")}
            <select className="nselect" style={{ width: "100%", marginTop: 4 }} value={currency} onChange={(e) => setCurrency(e.target.value as CurrencyCode)}>
              {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <label style={{ fontSize: 12, color: "#6F767E" }}>
            {t("Waiting On", "当前卡点状态")}
            <select className="nselect" style={{ width: "100%", marginTop: 4 }} value={waitingOn} onChange={(e) => setWaitingOn(e.target.value as WaitingOn)}>
              {WAITING_ON_VALUES.map((w) => <option key={w} value={w}>{WAITING_ON_META[w].zh}</option>)}
            </select>
          </label>
          <label style={{ fontSize: 12, color: "#6F767E" }}>
            {t("Expected Close (optional)", "预计成交日（可选）")}
            <input type="date" className="ninput" style={{ width: "100%", marginTop: 4 }} value={expectedClose} onChange={(e) => setExpectedClose(e.target.value)} />
          </label>
        </div>
        {err && <div style={{ fontSize: 12, color: "#D64545" }}>{err}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
          <button className="nbtn" onClick={() => setOpen(false)}>{t("Cancel", "取消")}</button>
          <button className="nbtn nbtn-accent" disabled={!accText.trim() || !title.trim() || busy} onClick={() => void submit()}>
            {busy ? t("Saving…", "保存中…") : t("Create Deal", "创建商机")}
          </button>
        </div>
      </ModalShell>
    </>
  );
}

export function NewCustomerButton({ onCreated }: { onCreated: () => void }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [rel, setRel] = useState<"client" | "partner" | "consultant">("client");
  const [industry, setIndustry] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const create = trpc.crm.account.create.useMutation();

  const submit = async () => {
    if (!name.trim() || create.isPending) return;
    setErr(null);
    try {
      await create.mutateAsync({
        name: name.trim(),
        relationshipType: rel,
        kind: "company",
        industry: industry.trim() || null,
        stage: rel === "client" ? "prospect" : rel === "partner" ? "candidate" : "identified",
      });
      setName(""); setIndustry(""); setOpen(false);
      onCreated();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <>
      <button className="nbtn nbtn-accent" onClick={() => setOpen(true)}>＋ {t("New Client", "新建客户")}</button>
      <ModalShell title={t("New Client / Partner", "新建客户 / 合作方")} open={open} onClose={() => setOpen(false)}>
        <label style={{ fontSize: 12, color: "#6F767E" }}>
          {t("Company / Organization Name", "机构/公司名称")}
          <input className="ninput" style={{ width: "100%", marginTop: 4 }} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("e.g. BioTech Corp", "例如 北科生物")} />
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <label style={{ fontSize: 12, color: "#6F767E" }}>
            {t("Relationship", "关系类型")}
            <select className="nselect" style={{ width: "100%", marginTop: 4 }} value={rel} onChange={(e) => setRel(e.target.value as typeof rel)}>
              <option value="client">{t("Client", "客户")}</option>
              <option value="partner">{t("Partner", "合作方")}</option>
              <option value="consultant">{t("Consultant", "顾问")}</option>
            </select>
          </label>
          <label style={{ fontSize: 12, color: "#6F767E" }}>
            {t("Industry (optional)", "行业（可选）")}
            <input className="ninput" style={{ width: "100%", marginTop: 4 }} value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder={t("e.g. SynBio / Food", "例如 合成生物 / 食品配料")} />
          </label>
        </div>
        {err && <div style={{ fontSize: 12, color: "#D64545" }}>{err}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
          <button className="nbtn" onClick={() => setOpen(false)}>{t("Cancel", "取消")}</button>
          <button className="nbtn nbtn-accent" disabled={!name.trim() || create.isPending} onClick={() => void submit()}>
            {create.isPending ? t("Saving…", "保存中…") : t("Create", "创建")}
          </button>
        </div>
      </ModalShell>
    </>
  );
}

export function NewSupplierButton({ onCreated }: { onCreated: () => void }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("cdmo");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>("CNY");
  const [err, setErr] = useState<string | null>(null);
  const create = trpc.crm.supplier.create.useMutation();

  const submit = async () => {
    if (!name.trim() || create.isPending) return;
    setErr(null);
    try {
      await create.mutateAsync({
        name: name.trim(),
        category,
        contactName: contactName.trim() || null,
        contactEmail: contactEmail.trim() || null,
        currency,
      });
      setName(""); setContactName(""); setContactEmail(""); setCurrency("CNY"); setOpen(false);
      onCreated();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <>
      <button className="nbtn nbtn-accent" onClick={() => setOpen(true)}>＋ {t("New Supplier", "新建供应商")}</button>
      <ModalShell title={t("New Supplier", "新建供应商")} open={open} onClose={() => setOpen(false)}>
        <label style={{ fontSize: 12, color: "#6F767E" }}>
          {t("Supplier Name", "供应商名称")}
          <input className="ninput" style={{ width: "100%", marginTop: 4 }} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 84px", gap: 8 }}>
          <label style={{ fontSize: 12, color: "#6F767E" }}>
            {t("Category", "类别")}
            <select className="nselect" style={{ width: "100%", marginTop: 4 }} value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="cdmo">CDMO</option>
              <option value="gene_synthesis">{t("Gene Synthesis", "基因合成")}</option>
              <option value="wetlab">{t("Wet Lab", "湿实验")}</option>
              <option value="pilot">{t("Pilot Process", "小试工艺")}</option>
              <option value="reagent">{t("Reagent", "试剂")}</option>
              <option value="equipment">{t("Equipment", "设备")}</option>
              <option value="other">{t("Other", "其他")}</option>
            </select>
          </label>
          <label style={{ fontSize: 12, color: "#6F767E" }}>
            {t("Currency", "币种")}
            <select className="nselect" style={{ width: "100%", marginTop: 4 }} value={currency} onChange={(e) => setCurrency(e.target.value as CurrencyCode)}>
              {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <label style={{ fontSize: 12, color: "#6F767E" }}>
            {t("Contact (optional)", "主联系人（可选）")}
            <input className="ninput" style={{ width: "100%", marginTop: 4 }} value={contactName} onChange={(e) => setContactName(e.target.value)} />
          </label>
          <label style={{ fontSize: 12, color: "#6F767E" }}>
            {t("Email (optional)", "对接邮箱（可选）")}
            <input className="ninput" style={{ width: "100%", marginTop: 4 }} value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="contact@vendor.com" />
          </label>
        </div>
        {err && <div style={{ fontSize: 12, color: "#D64545" }}>{err}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
          <button className="nbtn" onClick={() => setOpen(false)}>{t("Cancel", "取消")}</button>
          <button className="nbtn nbtn-accent" disabled={!name.trim() || create.isPending} onClick={() => void submit()}>
            {create.isPending ? t("Saving…", "保存中…") : t("Create", "创建")}
          </button>
        </div>
      </ModalShell>
    </>
  );
}

export function NewInvestorButton({ onCreated }: { onCreated: () => void }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [firm, setFirm] = useState("");
  const [round, setRound] = useState("");
  const [stage, setStage] = useState("contacted");
  const [contactName, setContactName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const create = trpc.crm.investor.create.useMutation();

  const submit = async () => {
    if (!name.trim() || create.isPending) return;
    setErr(null);
    try {
      await create.mutateAsync({
        name: name.trim(),
        firm: firm.trim() || null,
        round: round.trim() || null,
        stage: stage as never,
        contactName: contactName.trim() || null,
      });
      setName(""); setFirm(""); setRound(""); setContactName(""); setOpen(false);
      onCreated();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <>
      <button className="nbtn nbtn-accent" onClick={() => setOpen(true)}>＋ {t("New Investor", "新建投资人")}</button>
      <ModalShell title={t("New Investor / Fund", "新建投资人 / 基金")} open={open} onClose={() => setOpen(false)}>
        <label style={{ fontSize: 12, color: "#6F767E" }}>
          {t("Investor / Fund Name", "投资人 / 基金名称")}
          <input className="ninput" style={{ width: "100%", marginTop: 4 }} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <label style={{ fontSize: 12, color: "#6F767E" }}>
            {t("Stage", "阶段")}
            <select className="nselect" style={{ width: "100%", marginTop: 4 }} value={stage} onChange={(e) => setStage(e.target.value)}>
              {Object.entries(STAGE_LABELS.investor).map(([k, zh]) => <option key={k} value={k}>{zh}</option>)}
            </select>
          </label>
          <label style={{ fontSize: 12, color: "#6F767E" }}>
            {t("Round (optional)", "轮次（可选）")}
            <input className="ninput" style={{ width: "100%", marginTop: 4 }} value={round} onChange={(e) => setRound(e.target.value)} placeholder="seed-2026" />
          </label>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <label style={{ fontSize: 12, color: "#6F767E" }}>
            {t("Firm (optional)", "所属机构（可选）")}
            <input className="ninput" style={{ width: "100%", marginTop: 4 }} value={firm} onChange={(e) => setFirm(e.target.value)} />
          </label>
          <label style={{ fontSize: 12, color: "#6F767E" }}>
            {t("Contact (optional)", "对接人（可选）")}
            <input className="ninput" style={{ width: "100%", marginTop: 4 }} value={contactName} onChange={(e) => setContactName(e.target.value)} />
          </label>
        </div>
        {err && <div style={{ fontSize: 12, color: "#D64545" }}>{err}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
          <button className="nbtn" onClick={() => setOpen(false)}>{t("Cancel", "取消")}</button>
          <button className="nbtn nbtn-accent" disabled={!name.trim() || create.isPending} onClick={() => void submit()}>
            {create.isPending ? t("Saving…", "保存中…") : t("Create", "创建")}
          </button>
        </div>
      </ModalShell>
    </>
  );
}

export function NewPersonButton({ accounts, onCreated }: { accounts: { id: number; name: string }[]; onCreated: () => void }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [accText, setAccText] = useState("");
  const [title, setTitle] = useState("");
  const [email, setEmail] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const create = trpc.crm.contact.create.useMutation();
  const matched = accounts.find((a) => a.name.toLowerCase() === accText.trim().toLowerCase());

  const submit = async () => {
    if (!name.trim() || create.isPending) return;
    setErr(null);
    try {
      await create.mutateAsync({
        name: name.trim(),
        accountId: matched?.id ?? null,
        title: title.trim() || null,
        email: email.trim() || null,
      });
      setName(""); setAccText(""); setTitle(""); setEmail(""); setOpen(false);
      onCreated();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <>
      <button className="nbtn nbtn-accent" onClick={() => setOpen(true)}>＋ {t("New Contact", "新建人脉")}</button>
      <ModalShell title={t("New Contact", "新建人脉 / 联系人")} open={open} onClose={() => setOpen(false)}>
        <label style={{ fontSize: 12, color: "#6F767E" }}>
          {t("Name", "姓名")}
          <input className="ninput" style={{ width: "100%", marginTop: 4 }} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label style={{ fontSize: 12, color: "#6F767E" }}>
          {t("Linked Client (optional)", "挂靠客户（可选）")}
          <input list="wb-person-accounts" className="ninput" style={{ width: "100%", marginTop: 4 }} value={accText} onChange={(e) => setAccText(e.target.value)} placeholder={t("Leave empty for standalone contact", "留空表示独立人脉")} />
          <datalist id="wb-person-accounts">
            {accounts.map((a) => <option key={a.id} value={a.name} />)}
          </datalist>
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <label style={{ fontSize: 12, color: "#6F767E" }}>
            {t("Title (optional)", "职位（可选）")}
            <input className="ninput" style={{ width: "100%", marginTop: 4 }} value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label style={{ fontSize: 12, color: "#6F767E" }}>
            {t("Email (optional)", "邮箱（可选）")}
            <input className="ninput" style={{ width: "100%", marginTop: 4 }} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
        </div>
        {err && <div style={{ fontSize: 12, color: "#D64545" }}>{err}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
          <button className="nbtn" onClick={() => setOpen(false)}>{t("Cancel", "取消")}</button>
          <button className="nbtn nbtn-accent" disabled={!name.trim() || create.isPending} onClick={() => void submit()}>
            {create.isPending ? t("Saving…", "保存中…") : t("Create", "创建")}
          </button>
        </div>
      </ModalShell>
    </>
  );
}
