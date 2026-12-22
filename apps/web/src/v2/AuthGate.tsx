import {createContext,FormEvent,ReactNode,useContext,useEffect,useState} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {Eye,EyeOff,FlaskConical,Languages,LogIn,ShieldCheck} from 'lucide-react';
import {AccountDialog} from './AccountDialog';
import {EmailAccessPanel,readEmailAction} from './EmailAccessPanel';
import {AccountSession,AccountUser,accountMessage,accountRequest} from './account-api';
import chemMindMarkUrl from './assets/chemmind-mark-dark.svg';
import {localized,type InterfaceLanguage} from './localization';
import './accounts.css';
export const AUTH_REQUIRED_EVENT='auto-r:auth-required';
const INTERFACE_LANGUAGE_KEY='auto-r-interface-language',AUTH_CHANGE_KEY='chemmind-auth-change';
const AuthContext=createContext<{username:string;user:AccountUser|null;logout:()=>Promise<void>;updateUser:(user:AccountUser)=>void}>({username:'',user:null,logout:async()=>{},updateUser:()=>{}});
function initialLoginLanguage():InterfaceLanguage{try{return localStorage.getItem(INTERFACE_LANGUAGE_KEY)==='zh'?'zh':'en';}catch{return 'en';}}
export function useAuth(){return useContext(AuthContext);}
function clearResearchDrafts(){try{for(const key of Object.keys(sessionStorage))if(key.startsWith('auto-r:progress-draft:'))sessionStorage.removeItem(key);}catch{}}
function broadcast(){try{localStorage.setItem(AUTH_CHANGE_KEY,crypto.randomUUID());}catch{}}
export function AuthGate({children}:{children:ReactNode}){
 const client=useQueryClient();
 const [mode,setMode]=useState<'login'|'register'|'forgot'>('login');
 const [username,setUsername]=useState(''),[password,setPassword]=useState('');
 const [emailAction,setEmailAction]=useState(readEmailAction);
 useEffect(()=>{const read=()=>{const action=readEmailAction();if(action){setEmailAction(action);window.history.replaceState(null,'',window.location.pathname+window.location.search);}};read();window.addEventListener('hashchange',read);return()=>window.removeEventListener('hashchange',read);},[]);
 const [passwordVisible,setPasswordVisible]=useState(false),[language,setLanguage]=useState<InterfaceLanguage>(initialLoginLanguage);
 const t=(en:string,zh:string)=>localized(language,en,zh);
 const clearWorkspace=()=>{client.removeQueries({predicate:q=>q.queryKey[0]!=='auth-session'});clearResearchDrafts();};
 const session=useQuery({queryKey:['auth-session'],queryFn:async()=>{
  const next=await accountRequest<AccountSession>('session'),previous=client.getQueryData<AccountSession>(['auth-session']);
  if(previous?.user?.id!==next.user?.id)clearWorkspace();return next;
 },retry:false,staleTime:30000,refetchInterval:30000,refetchOnWindowFocus:true});
 const signIn=useMutation({mutationFn:()=>{
  return accountRequest<AccountSession>('login','POST',{username,password});
 },onSuccess:next=>{clearWorkspace();client.setQueryData(['auth-session'],next);setMode('login');setPassword('');broadcast();}});
 const logout=async()=>{await accountRequest('logout','POST');clearWorkspace();client.setQueryData(['auth-session'],{authenticated:false,user:null});broadcast();};
 const updateUser=(user:AccountUser)=>{client.setQueryData(['auth-session'],{authenticated:true,user});};
 useEffect(()=>{
  const requireAuth=()=>{client.removeQueries({predicate:q=>q.queryKey[0]!=='auth-session'});clearResearchDrafts();client.setQueryData(['auth-session'],{authenticated:false,user:null});};
  const crossTab=(event:StorageEvent)=>{if(event.key===AUTH_CHANGE_KEY){requireAuth();void client.invalidateQueries({queryKey:['auth-session']});}};
  window.addEventListener(AUTH_REQUIRED_EVENT,requireAuth);window.addEventListener('storage',crossTab);
  return()=>{window.removeEventListener(AUTH_REQUIRED_EVENT,requireAuth);window.removeEventListener('storage',crossTab);};
 },[client]);
 useEffect(()=>{document.documentElement.lang=language==='zh'?'zh-CN':'en';try{localStorage.setItem(INTERFACE_LANGUAGE_KEY,language);}catch{}},[language]);
 if(session.isLoading)return <main className="initial-loading"><span className="spinner"/> {t('Checking sign-in status','正在验证登录状态')}</main>;
 if(!emailAction&&session.data?.authenticated&&session.data.user){const user=session.data.user;return <AuthContext.Provider key={user.id} value={{username:user.username,user,logout,updateUser}}>{user.mustChangePassword?<main className="login-page"><AccountDialog language={language}/></main>:children}</AuthContext.Provider>;}
 if(session.isError)return <main className="initial-loading"><p role="status">{t('The service is temporarily unavailable. Your saved login has not been cleared.','服务暂时无法连接，已保存的登录信息没有被清除。')}</p><button className="button button-primary" onClick={()=>void session.refetch()}>{t('Reconnect','重新连接')}</button></main>;
 return <main className="login-page"><section className="login-shell" aria-labelledby="login-title">
  <header className="login-brand"><div className="login-brand-identity"><span className="login-brand-mark"><img src={chemMindMarkUrl} alt=""/></span><div><strong>ChemMind</strong><span>{t('AI Chemistry Research','AI 化学研究')}</span></div></div><div className="login-language-switch" role="group" aria-label={t('Language','语言')}><Languages size={15}/><button type="button" className={language==='en'?'is-active':''} aria-pressed={language==='en'} onClick={()=>setLanguage('en')}>EN</button><button type="button" className={language==='zh'?'is-active':''} aria-pressed={language==='zh'} onClick={()=>setLanguage('zh')}>中文</button></div></header>
  {emailAction||mode!=='login'?<EmailAccessPanel key={emailAction?.token||mode} mode={mode==='register'?'register':'forgot'} action={emailAction} language={language} onBack={()=>{setEmailAction(null);setMode('login');void client.invalidateQueries({queryKey:['auth-session']});}} onCompleted={()=>{clearWorkspace();client.setQueryData(['auth-session'],{authenticated:false,user:null});broadcast();}}/>:
  <form className="login-form" onSubmit={(e:FormEvent)=>{e.preventDefault();signIn.mutate();}}><div className="login-heading"><span className="page-kicker"><ShieldCheck size={14}/> {t('Your research workspace','您的研究空间')}</span><h1 id="login-title">{t('Sign in','登录')}</h1><p>{t('Continue your research in your private workspace.','登录您的独立研究空间，继续研究。')}</p></div>
   <label className="field-group"><span>{t('Username','用户名')}</span><input name="username" autoComplete="username" autoFocus required maxLength={120} value={username} onChange={e=>setUsername(e.target.value)}/></label>
   <label className="field-group"><span>{t('Password','密码')}</span><span className="password-field"><input name="password" type={passwordVisible?'text':'password'} autoComplete="current-password" required maxLength={256} value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" aria-label={passwordVisible?t('Hide password','隐藏密码'):t('Show password','显示密码')} onClick={()=>setPasswordVisible(v=>!v)}>{passwordVisible?<EyeOff size={17}/>:<Eye size={17}/>}</button></span></label>
   {signIn.isError&&<div className="login-error" role="alert">{accountMessage(signIn.error,language)}</div>}
   <button className="button button-primary login-submit" type="submit" disabled={signIn.isPending||!username.trim()||!password}>{signIn.isPending?<span className="spinner"/>:<LogIn size={17}/>} {signIn.isPending?t('Please wait…','请稍候…'):t('Sign in','登录')}</button>
   <div className="login-mode-switch"><span>{t('New to ChemMind?','首次使用 ChemMind？')}</span><button type="button" disabled={signIn.isPending} onClick={()=>{setMode('register');signIn.reset();setPassword('');}}>{t('Create account','注册账号')}</button></div>
   <div className="login-mode-switch"><button type="button" disabled={signIn.isPending} onClick={()=>{setMode('forgot');signIn.reset();setPassword('');}}>{t('Forgot password','忘记密码')}</button></div>
  </form>}
  <footer className="login-footer"><FlaskConical size={14}/> {t('Independent accounts · Private research records','独立账号 · 专属研究记录')}</footer>
 </section></main>;
}
