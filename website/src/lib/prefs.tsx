import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export type Theme = "dark" | "light";
export type Lang = "en" | "fa";

interface Prefs {
  theme: Theme;
  lang: Lang;
  setTheme: (t: Theme) => void;
  setLang: (l: Lang) => void;
}

const PrefsContext = createContext<Prefs>({ theme: "dark", lang: "en", setTheme: () => {}, setLang: () => {} });
export const usePrefs = () => useContext(PrefsContext);

const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private window: the choice lasts until the tab closes */
  }
};

/** What the inline script in index.html already put on <html> before the page drew, so nothing flashes. */
const initialTheme = (): Theme => (document.documentElement.dataset.theme === "light" ? "light" : "dark");
const initialLang = (): Lang => (document.documentElement.lang === "fa" ? "fa" : "en");

const META = {
  en: {
    title: "Widgeto — Your desktop, more alive",
    description:
      "Real desktop widgets for Windows, with a Dynamic Island and the everyday tools one shortcut away. Free and open source.",
  },
  fa: {
    title: "Widgeto — دسکتاپی زنده‌تر",
    description: "ویجت‌های واقعی برای دسکتاپ ویندوز، با جزیره‌ی پویا و ابزارهای روزمره در یک میان‌بر. رایگان و متن‌باز.",
  },
};

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(initialTheme);
  const [lang, setLangState] = useState<Lang>(initialLang);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#08090a" : "#f4f3ef");
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === "fa" ? "rtl" : "ltr";
    document.title = META[lang].title;
    document.querySelector('meta[name="description"]')?.setAttribute("content", META[lang].description);
  }, [lang]);

  const setTheme = useCallback((t: Theme) => {
    write("widgeto-site-theme", t);
    setThemeState(t);
  }, []);
  const setLang = useCallback((l: Lang) => {
    write("widgeto-site-lang", l);
    setLangState(l);
    // keep a shared link in the chosen language
    const url = new URL(location.href);
    if (l === "fa") url.searchParams.set("lang", "fa");
    else url.searchParams.delete("lang");
    history.replaceState(null, "", url);
  }, []);

  return <PrefsContext.Provider value={{ theme, lang, setTheme, setLang }}>{children}</PrefsContext.Provider>;
}

