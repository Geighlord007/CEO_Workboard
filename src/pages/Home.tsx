import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/hooks/useTheme";
import { LangToggle } from "@/components/LocaleControls";
import { useLocale } from "@/hooks/useLocale";
import { addDays, mondayOf, pad2, weekNo } from "@/lib/dates";
import { TooltipProvider } from "@/components/dash/Tooltip";
import { AiDrawer } from "@/components/dash/AiDrawer";
import {
  PipelineHeroCard,
  ExecutionSparklineCard,
  InvestorDonutCard,
  StageActivityBarCard,
} from "@/components/dash/OverviewCharts";
import { OverviewTablesCard, type OverviewTab } from "@/components/dash/OverviewTablesCard";
import { TasksCard } from "@/components/dash/TasksCard";
import { RisksCard } from "@/components/dash/RisksCard";
import { CalendarCard } from "@/components/dash/CalendarCard";
import { ScheduleCard } from "@/components/dash/ScheduleCard";
import { MilestonesCard } from "@/components/dash/MilestonesCard";
import { NotesCard } from "@/components/dash/NotesCard";
import { LinksCard } from "@/components/dash/LinksCard";
import { MobileDock } from "@/components/dash/MobileDock";
import { InstallPwa } from "@/components/InstallPwa";

type HomeView = "overview" | "tasks";

function DotLogo() {
  return (
    <span
      style={{
        width: 28,
        height: 28,
        borderRadius: 8,
        background: "#1F2128",
        display: "inline-grid",
        gridTemplateColumns: "repeat(2, 5px)",
        gap: 3,
        placeContent: "center",
        flexShrink: 0,
      }}
      aria-hidden="true"
    >
      <span style={{ width: 5, height: 5, borderRadius: 1.5, background: "#FFFFFF" }} />
      <span style={{ width: 5, height: 5, borderRadius: 1.5, background: "#9DA3AE" }} />
      <span style={{ width: 5, height: 5, borderRadius: 1.5, background: "#9DA3AE" }} />
      <span style={{ width: 5, height: 5, borderRadius: 1.5, background: "#FFFFFF" }} />
    </span>
  );
}

function PanelCard({
  title,
  badge,
  children,
}: {
  title: string;
  badge?: string;
  children: ReactNode;
}) {
  return (
    <section className="ncard wb-panel-pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: "var(--n-text)", letterSpacing: "-0.01em" }}>
          {title}
        </h3>
        {badge ? (
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: "var(--n-muted)",
              background: "var(--n-card2)",
              padding: "2px 8px",
              borderRadius: 999,
            }}
          >
            {badge}
          </span>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export default function Home() {
  const { user, isLoading, logout } = useAuth({ redirectOnUnauthenticated: true });
  useTheme();
  const { t } = useLocale();

  const [view, setView] = useState<HomeView>("overview");
  const [tableTab, setTableTab] = useState<OverviewTab>("opps");
  const [aiOpen, setAiOpen] = useState(false);
  const [aiDraft, setAiDraft] = useState("");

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
      <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center", background: "var(--n-bg)" }}>
        <div style={{ textAlign: "center" }}>
          <DotLogo />
          <div className="nlabel" style={{ marginTop: 12 }}>
            LOADING<span className="n-blink">●</span>
          </div>
        </div>
      </div>
    );
  }
  if (!user) return null;

  const isAdmin = user.role === "admin";
  const mon = mondayOf(new Date());
  const sun = addDays(mon, 6);
  const weekLabel = `W${pad2(weekNo(mon))} · ${mon.getMonth() + 1}.${mon.getDate()}–${sun.getMonth() + 1}.${sun.getDate()}`;

  const openAiWith = (prompt: string) => {
    setAiDraft(prompt);
    setAiOpen(true);
  };

  const jumpAlerts = () => {
    setTableTab("alerts");
    document.getElementById("overview-tables")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const navBtn = (active: boolean): React.CSSProperties => ({
    padding: "7px 14px",
    borderRadius: 999,
    fontSize: 13,
    fontWeight: active ? 600 : 500,
    background: active ? "#1F2128" : "transparent",
    color: active ? "#FFFFFF" : "var(--n-muted)",
    border: "none",
    cursor: "pointer",
    textDecoration: "none",
    display: "inline-flex",
    alignItems: "center",
    transition: "all 0.15s ease",
  });

  return (
    <TooltipProvider>
      <div style={{ minHeight: "100dvh", background: "var(--n-bg)", color: "var(--n-text)" }}>
        <header
          style={{
            position: "sticky",
            top: 0,
            zIndex: 30,
            background: "#FFFFFF",
            borderBottom: "1px solid var(--n-border-soft)",
          }}
        >
          <div className="wb-header-inner">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <DotLogo />
              <span style={{ fontSize: 17, fontWeight: 700, letterSpacing: "-0.02em", color: "#1F2128" }}>WorkBoard</span>
              <span
                className="wb-desktop-only"
                style={{
                  fontSize: 12,
                  fontWeight: 500,
                  color: "var(--n-muted)",
                  background: "var(--n-card2)",
                  padding: "4px 10px",
                  borderRadius: 999,
                }}
              >
                {weekLabel}
              </span>
            </div>

            <nav
              aria-label={t("Primary Navigation", "主视图切换")}
              className="wb-desktop-only"
              style={{
                alignItems: "center",
                gap: 4,
                background: "var(--n-card2)",
                padding: 4,
                borderRadius: 999,
              }}
            >
              <button style={navBtn(view === "overview")} onClick={() => setView("overview")}>
                {t("Overview", "总览")}
              </button>
              <button style={navBtn(view === "tasks")} onClick={() => setView("tasks")}>
                {t("Tasks & Schedule", "任务与日程")}
              </button>
              <Link to="/crm" style={navBtn(false)}>
                CRM
              </Link>
              {isAdmin && (
                <Link to="/data" style={navBtn(false)}>
                  {t("Data", "数据")}
                </Link>
              )}
            </nav>

            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <LangToggle />
              <button
                className="nbtn wb-desktop-only"
                onClick={() => setAiOpen(true)}
                style={{
                  background: "#EEF0FD",
                  color: "#4B57E8",
                  borderColor: "#D8DDFB",
                  fontWeight: 600,
                  borderRadius: 999,
                  padding: "6px 13px",
                  alignItems: "center",
                }}
              >
                ✦ {t("Ask DB", "问底账")} <span style={{ opacity: 0.7, fontSize: 11, marginLeft: 4 }}>⌘K</span>
              </button>
              <span className="wb-desktop-only" style={{ fontSize: 12, color: "var(--n-muted)", padding: "0 4px" }}>
                {user.name ?? (isAdmin ? t("Admin", "总助") : "CEO")}
              </span>
              <button className="nbtn" onClick={logout} style={{ borderRadius: 999 }}>
                {t("Sign Out", "退出")}
              </button>
            </div>
          </div>
        </header>
        <main className="wb-main">
          {view === "overview" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <div className="wb-grid-r1">
                <PipelineHeroCard onJumpAlerts={jumpAlerts} onOpenAi={openAiWith} />
                <ExecutionSparklineCard onOpenTasks={() => setView("tasks")} />
              </div>

              <div className="wb-grid-r2">
                <InvestorDonutCard />
                <StageActivityBarCard />
              </div>

              <div id="overview-tables">
                <OverviewTablesCard
                  isAdmin={isAdmin}
                  activeTab={tableTab}
                  onTabChange={setTableTab}
                  onOpenAi={openAiWith}
                />
              </div>

              <PanelCard title={t("Quick Links", "快捷链接")} badge={t("Shortcuts", "常用工作入口")}>
                <LinksCard compact={false} />
              </PanelCard>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <div className="wb-grid-t1">
                <PanelCard title={t("Weekly Tasks", "本周与下周任务")} badge={t("4 Tracks", "四条业务线")}>
                  <TasksCard compact={false} />
                </PanelCard>
                <PanelCard title={t("Risks & Blockers", "红灯风险与阻塞")} badge={t("Needs Action", "需协同处理")}>
                  <RisksCard compact={false} />
                </PanelCard>
              </div>

              <div className="wb-grid-t2">
                <PanelCard title={t("Calendar", "月历视图")}>
                  <CalendarCard compact={false} isAdmin={isAdmin} />
                </PanelCard>
                <PanelCard title={t("Today & Week Matrix", "今日日程与周矩阵")}>
                  <ScheduleCard compact={false} />
                </PanelCard>
              </div>

              <div className="wb-grid-t1">
                <MilestonesCard />
                <PanelCard title={t("Quick Notes", "随手便签")}>
                  <NotesCard />
                </PanelCard>
              </div>
            </div>
          )}
        </main>

        <style>{`
          .wb-grid-r1 { display: grid; grid-template-columns: 1.25fr 1fr; gap: 20px; }
          .wb-grid-r2 { display: grid; grid-template-columns: 1fr 1.6fr; gap: 20px; }
          .wb-grid-t1 { display: grid; grid-template-columns: 1.55fr 1fr; gap: 20px; }
          .wb-grid-t2 { display: grid; grid-template-columns: 1fr 1.2fr; gap: 20px; }
          @media (max-width: 1020px) {
            .wb-grid-r1, .wb-grid-r2, .wb-grid-t1, .wb-grid-t2 { grid-template-columns: 1fr; }
          }
        `}</style>

        <AiDrawer
          open={aiOpen}
          onClose={() => {
            setAiOpen(false);
            setAiDraft("");
          }}
          isAdmin={isAdmin}
          draftPrompt={aiDraft}
          onDraftChange={setAiDraft}
        />
        <div className="nx-dock-gap" aria-hidden />
        <MobileDock
          activeHomeView={view}
          onSelectHomeView={setView}
          onOpenAi={() => setAiOpen(true)}
        />
        <InstallPwa />
      </div>
    </TooltipProvider>
  );
}
