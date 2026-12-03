import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/hooks/useTheme";
import { LangToggle } from "@/components/LocaleControls";
import { useLocale } from "@/hooks/useLocale";
import { ReportPage } from "@/components/crm/ReportPage";
import { SamplesPage } from "@/components/crm/SamplesPage";
import { AiDrawer } from "@/components/dash/AiDrawer";
import { FollowupsPage } from "@/components/modules/FollowupsPage";
import { CustomersTable } from "@/components/modules/CustomersTable";
import { OpportunitiesTable } from "@/components/modules/OpportunitiesTable";
import { SuppliersTable } from "@/components/modules/SuppliersTable";
import { InvestorsTable } from "@/components/modules/InvestorsTable";
import { PeopleTable } from "@/components/modules/PeopleTable";
import { CompaniesTable } from "@/components/modules/CompaniesTable";
import { FundingEventsTable } from "@/components/modules/FundingEventsTable";
import { CompliancePage } from "@/components/modules/CompliancePage";
import { ContractsPage } from "@/components/modules/ContractsPage";
import { RfqsPage } from "@/components/modules/RfqsPage";
import { ResearchReportsPage } from "@/components/modules/ResearchReportsPage";
import { MobileDock } from "@/components/dash/MobileDock";
import { InstallPwa } from "@/components/InstallPwa";

/** 3×3 点阵 LOGO */
function DotLogo({ size = 18 }: { size?: number }) {
  const on = [0, 1, 2, 4, 5, 6, 7, 8];
  return (
    <svg width={size} height={size} viewBox="0 0 3 3" aria-hidden>
      {Array.from({ length: 9 }).map((_, i) => (
        <rect
          key={i}
          x={i % 3}
          y={Math.floor(i / 3)}
          width={0.72}
          height={0.72}
          rx={0.12}
          fill={on.includes(i) ? (i === 8 ? "var(--n-accent)" : "var(--n-text)") : "var(--n-lv1)"}
        />
      ))}
    </svg>
  );
}

type ModuleKey = "business" | "procurement" | "funding" | "people" | "intel" | "compliance" | "contracts" | "report";
type SubKey =
  | "customersTable" | "oppsTable" | "followupsBiz" | "samples"
  | "suppliersTable" | "rfqsTable" | "followupsSup"
  | "investorsTable" | "followupsInv"
  | "peopleTable" | "followupsPeople"
  | "companies" | "fundingEvents" | "researchReports"
  | "complianceItems"
  | "contractsLedger"
  | "report";

interface Sub { key: SubKey; label: string; en: string; el: (isAdmin: boolean) => React.ReactNode }
interface Module { key: ModuleKey; label: string; en: string; subs: Sub[] }

const MODULES: Module[] = [
  {
    key: "business", label: "业务", en: "Business",
    subs: [
      { key: "customersTable", label: "客户/合作方", en: "Accounts", el: (a) => <CustomersTable isAdmin={a} /> },
      { key: "oppsTable", label: "商机", en: "Opportunities", el: (a) => <OpportunitiesTable isAdmin={a} /> },
      { key: "followupsBiz", label: "跟进", en: "Follow-ups", el: (a) => <FollowupsPage types={["account"]} isAdmin={a} /> },
      { key: "samples", label: "样品", en: "Samples", el: (a) => <SamplesPage isAdmin={a} /> },
    ],
  },
  {
    key: "procurement", label: "采购", en: "Procurement",
    subs: [
      { key: "suppliersTable", label: "供应商", en: "Suppliers", el: (a) => <SuppliersTable isAdmin={a} /> },
      { key: "rfqsTable", label: "询价比价", en: "RFQs", el: (a) => <RfqsPage isAdmin={a} /> },
      { key: "followupsSup", label: "跟进", en: "Follow-ups", el: (a) => <FollowupsPage types={["supplier"]} isAdmin={a} /> },
    ],
  },
  {
    key: "funding", label: "融资", en: "Funding",
    subs: [
      { key: "investorsTable", label: "投资人/基金", en: "Investors", el: (a) => <InvestorsTable isAdmin={a} /> },
      { key: "followupsInv", label: "跟进", en: "Follow-ups", el: (a) => <FollowupsPage types={["investor"]} isAdmin={a} /> },
    ],
  },
  {
    key: "people", label: "人脉", en: "Network",
    subs: [
      { key: "peopleTable", label: "人脉簿", en: "Contacts", el: (a) => <PeopleTable isAdmin={a} /> },
      { key: "followupsPeople", label: "跟进", en: "Follow-ups", el: (a) => <FollowupsPage types={["contact"]} isAdmin={a} /> },
    ],
  },
  {
    key: "intel", label: "情报", en: "Intelligence",
    subs: [
      { key: "researchReports", label: "研究报告", en: "Research Reports", el: (a) => <ResearchReportsPage isAdmin={a} /> },
      { key: "companies", label: "公司档案", en: "Companies", el: (a) => <CompaniesTable isAdmin={a} /> },
      { key: "fundingEvents", label: "融资事件", en: "Funding Events", el: (a) => <FundingEventsTable isAdmin={a} /> },
    ],
  },
  {
    key: "compliance", label: "法规申报", en: "Regulatory Dossier",
    subs: [{ key: "complianceItems", label: "申报卷宗与材料清单", en: "Dossiers & Checklists", el: (a) => <CompliancePage isAdmin={a} /> }],
  },
  {
    key: "contracts", label: "合同台账", en: "Contracts",
    subs: [{ key: "contractsLedger", label: "全部合同与云盘归档", en: "Contracts & Archive", el: (a) => <ContractsPage isAdmin={a} /> }],
  },
  {
    key: "report", label: "报表", en: "Reports",
    subs: [{ key: "report", label: "周报/看板", en: "Weekly Report", el: () => <ReportPage /> }],
  },
];

export default function CrmPage() {
  const { user, isLoading, logout } = useAuth({ redirectOnUnauthenticated: true });
  useTheme();
  const { isEn, t } = useLocale();
  const [searchParams, setSearchParams] = useSearchParams();
  const initMod = (() => {
    const q = searchParams.get("mod") as ModuleKey | null;
    return q && MODULES.some((m) => m.key === q) ? q : "business";
  })();
  const [mod, setMod] = useState<ModuleKey>(initMod);
  const [sub, setSub] = useState<SubKey>(() => {
    const activeMod = MODULES.find((m) => m.key === initMod) ?? MODULES[0];
    const qSub = searchParams.get("sub") as SubKey | null;
    return qSub && activeMod.subs.some((s) => s.key === qSub) ? qSub : activeMod.subs[0].key;
  });
  const [aiOpen, setAiOpen] = useState(false);

  useEffect(() => {
    const qMod = searchParams.get("mod") as ModuleKey | null;
    if (qMod && MODULES.some((m) => m.key === qMod)) {
      setMod(qMod);
      const targetMod = MODULES.find((m) => m.key === qMod) ?? MODULES[0];
      const qSub = searchParams.get("sub") as SubKey | null;
      setSub(qSub && targetMod.subs.some((s) => s.key === qSub) ? qSub : targetMod.subs[0].key);
    }
  }, [searchParams]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAiOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (isLoading) {
    return (
      <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}>
        <div style={{ textAlign: "center" }}>
          <DotLogo size={30} />
          <div className="nlabel" style={{ marginTop: 12 }}>
            LOADING<span className="n-blink">●</span>
          </div>
        </div>
      </div>
    );
  }
  if (!user) return null;

  const isAdmin = user.role === "admin";
  const activeModule = MODULES.find((m) => m.key === mod) ?? MODULES[0];
  const activeSub = activeModule.subs.find((s) => s.key === sub) ?? activeModule.subs[0];

  const pickModule = (m: Module) => {
    setMod(m.key);
    setSub(m.subs[0].key);
    setSearchParams({ mod: m.key }, { replace: true });
  };

  return (
    <div style={{ minHeight: "100dvh", background: "var(--n-bg)" }}>
      <div style={{ maxWidth: 1560, margin: "0 auto", padding: "12px 16px 8px" }}>
        {/* 顶栏 */}
        <header
          style={{
            display: "flex", alignItems: "center", gap: 12, padding: "2px 2px 12px", flexWrap: "wrap",
          }}
        >
          <span className="nx-logo"><DotLogo /></span>
          <Link to="/" className="nbtn wb-desktop-only" style={{ textDecoration: "none" }}>
            ← {t("Board", "返回看板")}
          </Link>
          <span className="font-dot nx-brand" style={{ fontSize: 17, letterSpacing: "-0.02em" }}>
            WorkBoard · CRM
          </span>
          <span
            className="nlabel wb-desktop-only"
            style={{
              color: isAdmin ? "var(--n-accent)" : "var(--n-dim)",
              border: "1px solid var(--n-border)",
              borderRadius: 999,
              padding: "2px 10px",
            }}
          >
            {isAdmin ? t("Admin · Full Access", "总助 · 全权限") : t("CEO · Edit (No Delete)", "CEO · 协作（防误删）")}
          </span>
          <span style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <LangToggle />
            <button
              className="nbtn wb-desktop-only"
              onClick={() => setAiOpen(true)}
              style={{
                background: "#EEF0FD",
                color: "#4B57E8",
                borderColor: "#D8DDFB",
                fontWeight: 600,
              }}
            >
              ✦ {t("Ask DB", "问底账")} <span style={{ opacity: 0.7, fontSize: 11, marginLeft: 4 }}>⌘K</span>
            </button>
            <span className="nlabel wb-desktop-only" style={{ color: "var(--n-faint)" }}>
              {user.name ?? t("User", "用户")}
            </span>
            <button className="nbtn" onClick={logout}>
              {t("Sign Out", "退出")}
            </button>
          </span>
        </header>

        <AiDrawer open={aiOpen} onClose={() => setAiOpen(false)} isAdmin={isAdmin} />

        {/* 一级模块：业务 / 采购 / 融资 / 人脉 / 情报 / 报表 */}
        <nav className="wb-pill-scroll" style={{ marginBottom: 8 }}>
          {MODULES.map((m) => (
            <button
              key={m.key}
              className="nbtn"
              onClick={() => pickModule(m)}
              title={m.en}
              style={
                mod === m.key
                  ? { background: "#1F2128", color: "#FFFFFF", borderColor: "#1F2128" }
                  : undefined
              }
            >
              {isEn ? m.en : m.label}
            </button>
          ))}
        </nav>

        {/* 二级子页 */}
        {activeModule.subs.length > 1 && (
          <nav className="wb-pill-scroll" style={{ marginBottom: 12, opacity: 0.95 }}>
            {activeModule.subs.map((s) => (
              <button
                key={s.key}
                className="nbtn"
                onClick={() => setSub(s.key)}
                style={
                  sub === s.key
                    ? { color: "var(--n-accent)", borderColor: "var(--n-accent)" }
                    : { opacity: 0.7 }
                }
              >
                {isEn ? s.en : s.label}
              </button>
            ))}
          </nav>
        )}

        {/* 页面内容（切换带入场动效） */}
        <main style={{ minHeight: "calc(100dvh - 160px)" }}>
          <div key={`${mod}-${sub}`} className="nx-tab-in">
            {activeSub.el(isAdmin)}
          </div>
        </main>
      </div>

      {/* 手机端：底部 Dock 占位 + Dock + 安装引导 */}
      <div className="nx-dock-gap" aria-hidden />
      <MobileDock onOpenAi={() => setAiOpen(true)} />
      <InstallPwa />
    </div>
  );
}
