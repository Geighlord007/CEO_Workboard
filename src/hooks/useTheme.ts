import { useEffect } from "react";

export type Theme = "light";

/** 统一锁定为现代浅色商务主题（无深浅切换） */
export function useTheme(): [Theme, () => void] {
  useEffect(() => {
    document.documentElement.dataset.theme = "light";
    document.documentElement.classList.remove("dark");
  }, []);

  return ["light", () => {}];
}
