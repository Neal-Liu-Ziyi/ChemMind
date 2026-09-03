import { createContext, FormEvent, ReactNode, useContext, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, FlaskConical, LogIn, ShieldCheck } from "lucide-react";
import { api, ApiError } from "./api";
import autoRMarkUrl from "./assets/auto-r-mark.svg";

export const AUTH_REQUIRED_EVENT = "auto-r:auth-required";
const AuthContext = createContext<{ username: string; logout: () => Promise<void> }>({ username: "", logout: async () => {} });

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthGate({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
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

  if (session.isLoading) return <main className="initial-loading"><span className="spinner" /> 正在验证登录状态</main>;
  if (session.data?.authenticated) return <AuthContext.Provider value={{ username: session.data.user?.username || "", logout }}>{children}</AuthContext.Provider>;

  const error = login.error instanceof ApiError || login.error instanceof Error ? login.error.message : "登录失败，请重试。";
  return <main className="login-page">
    <section className="login-shell" aria-labelledby="login-title">
      <header className="login-brand">
        <span className="login-brand-mark"><img src={autoRMarkUrl} alt="" /></span>
        <div><strong>AUTO R</strong><span>自主化学研究</span></div>
      </header>
      <form className="login-form" onSubmit={(event: FormEvent) => { event.preventDefault(); login.mutate(); }}>
        <div className="login-heading"><span className="page-kicker"><ShieldCheck size={14} /> 研究工作台</span><h1 id="login-title">登录</h1><p>请使用研究账户继续。</p></div>
        <label className="field-group"><span>用户名</span><input name="username" autoComplete="username" autoFocus value={username} onChange={(event) => setUsername(event.target.value)} required /></label>
        <label className="field-group"><span>密码</span><span className="password-field"><input name="password" type={passwordVisible ? "text" : "password"} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /><button type="button" aria-label={passwordVisible ? "隐藏密码" : "显示密码"} title={passwordVisible ? "隐藏密码" : "显示密码"} onClick={() => setPasswordVisible((current) => !current)}>{passwordVisible ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label>
        {login.isError && <div className="login-error" role="alert">{error}</div>}
        <button className="button button-primary login-submit" type="submit" disabled={login.isPending || !username.trim() || !password}>{login.isPending ? <span className="spinner" /> : <LogIn size={17} />} {login.isPending ? "正在登录" : "登录"}</button>
      </form>
      <footer className="login-footer"><FlaskConical size={14} /> 仅限授权研究人员</footer>
    </section>
  </main>;
}
