import { Link, useLocation } from "react-router";
import { ArrowUp, CalendarCheck2, LayoutGrid, Sparkles, UsersRound } from "lucide-react";
import { useLocale } from "@/hooks/useLocale";

/**
 * 底部应用 Dock（仅手机显示）
 */
export function MobileDock({
  activeHomeView,
  onSelectHomeView,
  onOpenAi,
}: {
  activeHomeView?: "overview" | "tasks";
  onSelectHomeView?: (v: "overview" | "tasks") => void;
  onOpenAi?: () => void;
}) {
  const { pathname } = useLocation();
  const { t } = useLocale();
  const isHome = pathname === "/";
  const isCrm = pathname.startsWith("/crm");

  return (
    <nav className="nx-dock" aria-label={t("Bottom Navigation", "底部导航")}>
      {isHome && onSelectHomeView ? (
        <>
          <button
            type="button"
            className={`nx-item${activeHomeView !== "tasks" ? " is-active" : ""}`}
            onClick={() => onSelectHomeView("overview")}
            aria-label={t("Overview", "总览")}
          >
            <span className="nx-item-ico"><LayoutGrid size={15} strokeWidth={2.2} /></span>
            <span className="nx-item-lbl">{t("Overview", "总览")}</span>
          </button>
          <button
            type="button"
            className={`nx-item${activeHomeView === "tasks" ? " is-active" : ""}`}
            onClick={() => onSelectHomeView("tasks")}
            aria-label={t("This Week", "本周推进")}
          >
            <span className="nx-item-ico"><CalendarCheck2 size={15} strokeWidth={2.2} /></span>
            <span className="nx-item-lbl">{t("Week", "本周")}</span>
          </button>
        </>
      ) : (
        <>
          <Link to="/" className={`nx-item${isHome ? " is-active" : ""}`} aria-label={t("Overview", "总览")}>
            <span className="nx-item-ico"><LayoutGrid size={15} strokeWidth={2.2} /></span>
            <span className="nx-item-lbl">{t("Overview", "总览")}</span>
          </Link>
          <Link to="/?view=tasks" className="nx-item" aria-label={t("This Week", "本周推进")}>
            <span className="nx-item-ico"><CalendarCheck2 size={15} strokeWidth={2.2} /></span>
            <span className="nx-item-lbl">{t("Week", "本周")}</span>
          </Link>
        </>
      )}
      <Link to="/crm" className={`nx-item${isCrm ? " is-active" : ""}`} aria-label="CRM">
        <span className="nx-item-ico"><UsersRound size={15} strokeWidth={2.2} /></span>
        <span className="nx-item-lbl">CRM</span>
      </Link>
      {onOpenAi ? (
        <button type="button" className="nx-item" onClick={onOpenAi} aria-label={t("Ask DB", "问底账")}>
          <span className="nx-item-ico"><Sparkles size={15} strokeWidth={2.2} /></span>
          <span className="nx-item-lbl">{t("Ask", "AI")}</span>
        </button>
      ) : (
        <button
          type="button"
          className="nx-item"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label={t("Top", "置顶")}
        >
          <span className="nx-item-ico"><ArrowUp size={15} strokeWidth={2.2} /></span>
          <span className="nx-item-lbl">{t("Top", "置顶")}</span>
        </button>
      )}
    </nav>
  );
}
