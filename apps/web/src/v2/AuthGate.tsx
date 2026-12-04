import {createContext,FormEvent,ReactNode,useContext,useEffect,useState} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {Eye,EyeOff,FlaskConical,Languages,LogIn,ShieldCheck,UserPlus} from 'lucide-react';
import {AccountDialog} from './AccountDialog';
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
 const [mode,setMode]=useState<'login'|'register'>('login');
 const [username,setUsername]=useState(''),[password,setPassword]=useState(''),[confirmPassword,setConfirmPassword]=useState('');
 const [displayName,setDisplayName]=useState(''),[email,setEmail]=useState('');
 const [passwordVisible,setPasswordVisible]=useState(false),[language,setLanguage]=useState<InterfaceLanguage>(initialLoginLanguage);
 const t=(en:string,zh:string)=>localized(language,en,zh);
 const clearWorkspace=()=>{client.removeQueries({predicate:q=>q.queryKey[0]!=='auth-session'});clearResearchDrafts();};
 const session=useQuery({queryKey:['auth-session'],queryFn:async()=>{
  const next=await accountRequest<AccountSession>('session'),previous=client.getQueryData<AccountSession>(['auth-session']);
  if(previous?.user?.id!==next.user?.id)clearWorkspace();return next;
 },retry:false,staleTime:30000,refetchInterval:30000,refetchOnWindowFocus:true});
 const signIn=useMutation({mutationFn:()=>{
  if(mode==='register'&&password!==confirmPassword)throw new Error('PASSWORD_MISMATCH');
  return accountRequest<AccountSession>(mode,'POST',{username,password,...(mode==='register'?{displayName,email}:{})});
 },onSuccess:next=>{clearWorkspace();client.setQueryData(['auth-session'],next);setMode('login');setPassword('');setConfirmPassword('');broadcast();}});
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
 if(session.data?.authenticated&&session.data.user){const user=session.data.user;return <AuthContext.Provider key={user.id} value={{username:user.username,user,logout,updateUser}}>{user.mustChangePassword?<main className="login-page"><AccountDialog language={language}/></main>:children}</AuthContext.Provider>;}
 if(session.isError)return <main className="initial-loading"><p role="status">{t('The service is temporarily unavailable. Your saved login has not been cleared.','服务暂时无法连接，已保存的登录信息没有被清除。')}</p><button className="button button-primary" onClick={()=>void session.refetch()}>{t('Reconnect','重新连接')}</button></main>;
 const register=mode==='register';
 return <main className="login-page"><section className="login-shell" aria-labelledby="login-title">
  <header className="login-brand"><div className="login-brand-identity"><span className="login-brand-mark"><img src={chemMindMarkUrl} alt=""/></span><div><strong>ChemMind</strong><span>{t('AI Chemistry Research','AI 化学研究')}</span></div></div><div className="login-language-switch" role="group" aria-label={t('Language','语言')}><Languages size={15}/><button type="button" className={language==='en'?'is-active':''} aria-pressed={language==='en'} onClick={()=>setLanguage('en')}>EN</button><button type="button" className={language==='zh'?'is-active':''} aria-pressed={language==='zh'} onClick={()=>setLanguage('zh')}>中文</button></div></header>
  <form className="login-form" onSubmit={(e:FormEvent)=>{e.preventDefault();signIn.mutate();}}><div className="login-heading"><span className="page-kicker"><ShieldCheck size={14}/> {t('Your research workspace','您的研究空间')}</span><h1 id="login-title">{register?t('Create account','注册账号'):t('Sign in','登录')}</h1><p>{register?t('Start with your own projects, literature and research records.','创建账号，独立管理您的项目、文献和研究记录。'):t('Continue your research in your private workspace.','登录您的独立研究空间，继续研究。')}</p></div>
   {register&&<label className="field-group"><span>{t('Display name','显示名称')}</span><input name="displayName" autoComplete="name" required maxLength={100} value={displayName} onChange={e=>setDisplayName(e.target.value)}/></label>}
   <label className="field-group"><span>{t('Username','用户名')}</span><input name="username" autoComplete="username" autoFocus required maxLength={register?48:120} minLength={register?3:undefined} pattern={register?'[a-zA-Z0-9][a-zA-Z0-9_.\\-]{2,47}':undefined} value={username} onChange={e=>setUsername(e.target.value)}/></label>
   {register&&<><p className="login-help">{t('3–48 letters, numbers, dots, underscores or hyphens. Usernames are case-insensitive.','3–48 位字母、数字、点、下划线或连字符，不区分大小写。')}</p><label className="field-group"><span>{t('Contact email (optional)','联系邮箱（可选）')}</span><input name="email" type="email" autoComplete="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label></>}
   <label className="field-group"><span>{t('Password','密码')}</span><span className="password-field"><input name="password" type={passwordVisible?'text':'password'} autoComplete={register?'new-password':'current-password'} required minLength={register?12:undefined} maxLength={256} value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" aria-label={passwordVisible?t('Hide password','隐藏密码'):t('Show password','显示密码')} onClick={()=>setPasswordVisible(v=>!v)}>{passwordVisible?<EyeOff size={17}/>:<Eye size={17}/>}</button></span></label>
   {register&&<><label className="field-group"><span>{t('Confirm password','确认密码')}</span><input name="confirmPassword" type="password" autoComplete="new-password" required value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)}/></label><p className="login-help">{t('Use at least 12 characters.','密码至少 12 位。')}</p></>}
   {signIn.isError&&<div className="login-error" role="alert">{accountMessage(signIn.error,language)}</div>}
   <button className="button button-primary login-submit" type="submit" disabled={signIn.isPending||!username.trim()||!password}>{signIn.isPending?<span className="spinner"/>:register?<UserPlus size={17}/>:<LogIn size={17}/>} {signIn.isPending?t('Please wait…','请稍候…'):register?t('Create account','注册账号'):t('Sign in','登录')}</button>
   <div className="login-mode-switch"><span>{register?t('Already have an account?','已有账号？'):t('New to ChemMind?','首次使用 ChemMind？')}</span><button type="button" disabled={signIn.isPending} onClick={()=>{setMode(register?'login':'register');signIn.reset();setPassword('');setConfirmPassword('');}}>{register?t('Sign in','登录'):t('Create account','注册账号')}</button></div>
   {!register&&<p className="login-help">{t('Forgot your password? Ask your administrator to reset it.','忘记密码？请联系管理员重置。')}</p>}
  </form><footer className="login-footer"><FlaskConical size={14}/> {t('Independent accounts · Private research records','独立账号 · 专属研究记录')}</footer>
 </section></main>;
}
