import { useEffect, useState } from "react";
import { useLocale } from "@/hooks/useLocale";

/**
 * PWA 安装引导（仅手机、非独立运行模式显示）
 *  - 浏览器抛 beforeinstallprompt → 直接唤起系统安装弹窗
 *  - 不支持的浏览器 → 内联提示菜单操作步骤
 *  - 已安装 / 已关闭 → 不再打扰（记忆在 localStorage）
 */

const KEY = "workboard-install-closed";

declare global {
  interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
  }
  interface WindowEventMap {
    beforeinstallprompt: BeforeInstallPromptEvent;
    appinstalled: Event;
  }
}

export function InstallPwa() {
  const { isEn, t } = useLocale();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(KEY) === "1";
    } catch {
      return false;
    }
  });
  const [installed, setInstalled] = useState(false);
  const [standalone] = useState(
    () =>
      typeof window !== "undefined" &&
      (window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as { standalone?: boolean }).standalone === true),
  );
  const [isMobile, setIsMobile] = useState(false);
  const [evt, setEvt] = useState<BeforeInstallPromptEvent | null>(null);
  const [manual, setManual] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 760px)");
    const upd = () => setIsMobile(mq.matches);
    upd();
    mq.addEventListener("change", upd);
    return () => mq.removeEventListener("change", upd);
  }, []);

  useEffect(() => {
    const onBip = (e: BeforeInstallPromptEvent) => {
      e.preventDefault();
      setEvt(e);
    };
    const onInst = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onBip);
    window.addEventListener("appinstalled", onInst);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBip);
      window.removeEventListener("appinstalled", onInst);
    };
  }, []);

  const install = async () => {
    if (evt) {
      const e = evt;
      setEvt(null);
      try {
        await e.prompt();
      } catch {
        setManual(true);
      }
    } else {
      setManual(true);
    }
  };

  const close = () => {
    setDismissed(true);
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* ignore */
    }
  };

  const show = isMobile && !standalone && !installed && !dismissed;
  if (!show) return null;

  return (
    <div className="nx-install" role="note">
      <span className="nx-install-txt">
        {manual ? (
          isEn ? (
            <>Open browser <b>Menu</b> → <b>Add to Home Screen / Install</b> for full-screen app mode</>
          ) : (
            <>打开浏览器右上角 <b>菜单</b> → <b>安装应用 / 添加到主屏幕</b>，即可像 App 一样使用</>
          )
        ) : (
          isEn ? (
            <>Install <b>WorkBoard</b> to your home screen for quick full-screen access</>
          ) : (
            <>把 <b>WorkBoard</b> 装到手机桌面 · 独立全屏 + 随时可用</>
          )
        )}
      </span>
      <button
        className="nbtn nbtn-accent"
        onClick={manual ? close : install}
        style={{ flex: "none", padding: "6px 14px", fontSize: 11 }}
      >
        {manual ? t("Got it", "知道了") : t("Install", "安装")}
      </button>
      <button
        className="nicon"
        onClick={close}
        aria-label={t("Dismiss prompt", "关闭提示")}
        style={{ flex: "none", fontSize: 15, lineHeight: 1, padding: "4px 7px" }}
      >
        ×
      </button>
    </div>
  );
}
