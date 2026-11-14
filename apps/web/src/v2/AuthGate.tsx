import { createContext, FormEvent, ReactNode, useContext, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, FlaskConical, Languages, LogIn, ShieldCheck } from "lucide-react";
import { api, ApiError } from "./api";
import chemMindMarkUrl from "./assets/chemmind-mark-dark.svg";
import { localized, type InterfaceLanguage } from "./localization";

export const AUTH_REQUIRED_EVENT = "auto-r:auth-required";
const INTERFACE_LANGUAGE_KEY = "auto-r-interface-language";
const AuthContext = createContext<{ username: string; logout: () => Promise<void> }>({ username: "", logout: async () => {} });

function initialLoginLanguage(): InterfaceLanguage {
  try { return localStorage.getItem(INTERFACE_LANGUAGE_KEY) === "zh" ? "zh" : "en"; } catch { return "en"; }
}

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthGate({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [language, setLanguage] = useState<InterfaceLanguage>(initialLoginLanguage);
  const t = (english: string, chinese: string) => localized(language, english, chinese);
  const session = useQuery({ queryKey: ["auth-session"], queryFn: api.authSession, retry: false, staleTime: 60_000 });
  const login = useMutation({
    mutationFn: () => api.login(username, password),
    onSuccess: (next) => {
      queryClient.setQueryData(["auth-session"], next);
      setPassword("");
    }
  });
  const logout = async () => {
    await api.logout();
    queryClient.clear();
    queryClient.setQueryData(["auth-session"], { authenticated: false, user: null });
  };

  useEffect(() => {
    const requireAuthentication = () => queryClient.setQueryData(["auth-session"], { authenticated: false, user: null });
    window.addEventListener(AUTH_REQUIRED_EVENT, requireAuthentication);
    return () => window.removeEventListener(AUTH_REQUIRED_EVENT, requireAuthentication);
  }, [queryClient]);

  useEffect(() => {
    document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
    try { localStorage.setItem(INTERFACE_LANGUAGE_KEY, language); } catch { /* Session-only preference. */ }
  }, [language]);

  if (session.isLoading) return <main className="initial-loading"><span className="spinner" /> {t("Checking sign-in status", "正在验证登录状态")}</main>;
  if (session.data?.authenticated) return <AuthContext.Provider value={{ username: session.data.user?.username || "", logout }}>{children}</AuthContext.Provider>;
  if(session.isError)return <main className="initial-loading"><p role="status">{t('The service is temporarily unavailable. Your saved login has not been cleared.','服务暂时无法连接，已保存的登录信息没有被清除。')}</p><button className="button button-primary" onClick={()=>void session.refetch()}>{t('Reconnect','重新连接')}</button></main>;

  const error = login.error instanceof ApiError || login.error instanceof Error
    ? t("Incorrect username or password.", "用户名或密码不正确。")
    : t("Sign-in failed. Try again.", "登录失败，请重试。");
  return <main className="login-page">
    <section className="login-shell" aria-labelledby="login-title">
      <header className="login-brand">
        <div className="login-brand-identity"><span className="login-brand-mark"><img src={chemMindMarkUrl} alt="" /></span><div><strong>ChemMind</strong><span>{t("AI Chemistry Research", "AI 化学研究")}</span></div></div>
        <div className="login-language-switch" role="group" aria-label={t("Language", "语言")}><Languages size={15} aria-hidden="true" /><button type="button" className={language === "en" ? "is-active" : ""} aria-pressed={language === "en"} onClick={() => setLanguage("en")}>EN</button><button type="button" className={language === "zh" ? "is-active" : ""} aria-pressed={language === "zh"} onClick={() => setLanguage("zh")}>中文</button></div>
      </header>
      <form className="login-form" onSubmit={(event: FormEvent) => { event.preventDefault(); login.mutate(); }}>
        <div className="login-heading"><span className="page-kicker"><ShieldCheck size={14} /> {t("Research workspace", "研究工作台")}</span><h1 id="login-title">{t("Sign in", "登录")}</h1><p>{t("Use your research account to continue. Stay signed in on this browser until you sign out; active sessions renew automatically.", "请使用研究账户继续。此浏览器会保持登录，使用时自动续期；可随时主动退出。")}</p></div>
        <label className="field-group"><span>{t("Username", "用户名")}</span><input name="username" autoComplete="username" autoFocus value={username} onChange={(event) => setUsername(event.target.value)} required /></label>
        <label className="field-group"><span>{t("Password", "密码")}</span><span className="password-field"><input name="password" type={passwordVisible ? "text" : "password"} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /><button type="button" aria-label={passwordVisible ? t("Hide password", "隐藏密码") : t("Show password", "显示密码")} title={passwordVisible ? t("Hide password", "隐藏密码") : t("Show password", "显示密码")} onClick={() => setPasswordVisible((current) => !current)}>{passwordVisible ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label>
        {login.isError && <div className="login-error" role="alert">{error}</div>}
        <button className="button button-primary login-submit" type="submit" disabled={login.isPending || !username.trim() || !password}>{login.isPending ? <span className="spinner" /> : <LogIn size={17} />} {login.isPending ? t("Signing in", "正在登录") : t("Sign in", "登录")}</button>
      </form>
      <footer className="login-footer"><FlaskConical size={14} /> {t("Authorized researchers only", "仅限授权研究人员")}</footer>
    </section>
  </main>;
}
