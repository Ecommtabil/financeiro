import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Moon } from "lucide-react";
import { Switch } from "@/components/ui/switch";

type Theme = "light" | "dark";
const ThemeContext = createContext<{ theme: Theme; setTheme: (theme: Theme) => void }>({ theme: "light", setTheme: () => {} });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("light");
  useEffect(() => {
    let saved: Theme = "light";
    try { if (localStorage.getItem("fluxo-theme") === "dark") saved = "dark"; } catch { /* Storage may be unavailable. */ }
    setThemeState(saved);
    document.documentElement.classList.toggle("dark", saved === "dark");
  }, []);

  const setTheme = (value: Theme) => {
    setThemeState(value);
    document.documentElement.classList.toggle("dark", value === "dark");
    try { localStorage.setItem("fluxo-theme", value); } catch { /* Keep the current session usable. */ }
  };
  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 px-5 py-4 text-sm text-sidebar-foreground">
      <span className="flex items-center gap-2"><Moon className="size-4" />Modo escuro</span>
      <Switch aria-label="Modo escuro" checked={theme === "dark"} onCheckedChange={(checked) => setTheme(checked ? "dark" : "light")} />
    </label>
  );
}