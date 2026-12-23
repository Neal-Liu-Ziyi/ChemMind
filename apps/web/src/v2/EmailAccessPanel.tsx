import {FormEvent,useState} from 'react';
import {useMutation,useQuery} from '@tanstack/react-query';
import {Eye,EyeOff} from 'lucide-react';
import {accountMessage,accountRequest} from './account-api';
export type EmailAction={purpose:'register'|'bind'|'reset';token:string};
export function readEmailAction():EmailAction|null{
 const p=new URLSearchParams(window.location.hash.slice(1)),purpose=p.get('account-action'),token=p.get('token');
 return ['register','bind','reset'].includes(purpose||'')&&token?{purpose:purpose as EmailAction['purpose'],token}:null;
}
export function EmailAccessPanel({mode,action,language,onBack,onCompleted}:{mode:'register'|'forgot';action:EmailAction|null;language:string;onBack:()=>void;onCompleted:()=>void}){
 const t=(en:string,zh:string)=>language==='zh'?zh:en;
 const [username,setUsername]=useState(''),[displayName,setDisplayName]=useState(''),[email,setEmail]=useState('');
 const [password,setPassword]=useState(''),[confirm,setConfirm]=useState('');
 const [showPassword,setShowPassword]=useState(false),[showConfirm,setShowConfirm]=useState(false);
 const capabilities=useQuery({queryKey:['auth-capabilities'],queryFn:()=>accountRequest<{emailEnabled:boolean}>('capabilities'),enabled:!action});
 const request=useMutation({mutationFn:async()=>{
  if(action){
   if(action.purpose!=='bind'&&password!==confirm)throw new Error('PASSWORD_MISMATCH');
   return accountRequest(action.purpose==='reset'?'reset-password':'verify-email','POST',{token:action.token,purpose:action.purpose,newPassword:password});
  }
  return accountRequest(mode==='register'?'register':'forgot-password','POST',{username,displayName,email,language});
 },onSuccess:()=>{setPassword('');setConfirm('');setShowPassword(false);setShowConfirm(false);if(action)onCompleted();}});
 const title=action?(action.purpose==='register'?t('Complete registration','完成注册'):action.purpose==='bind'?t('Verify email','验证邮箱'):t('Reset password','重置密码')):mode==='register'?t('Create account','注册账号'):t('Forgot password','忘记密码');
 const success=action?t('Completed. Please sign in with your password.','操作成功，请使用您的密码登录。'):mode==='register'?t('If this email is available, a verification link has been sent. Open it to choose your password and finish registration. Already registered? Sign in or reset your password.','如果该邮箱可用于注册，验证邮件已发送。请打开链接设置密码并完成注册。如果已经注册，请登录或找回密码。'):t('If this email is verified for an active account, a reset link has been sent. Check your inbox and spam folder.','如果该邮箱已绑定有效账号，重置邮件已发送。请检查收件箱及垃圾邮件。');
 const submit=(e:FormEvent)=>{e.preventDefault();request.mutate();};
 return <div className="login-form email-access-panel"><div className="login-heading"><h1 id="login-title">{title}</h1><p>{action?(action.purpose==='bind'?t('Confirm this email binding. You will need to sign in again.','确认绑定此邮箱。完成后需要重新登录。'):t('Choose a password of at least 12 characters.','请设置至少 12 位的密码。')):mode==='register'?t('Verify your email, then set your password. One email belongs to one account.','先验证邮箱，再设置密码。一个邮箱只能绑定一个账号。'):t('Use the email you previously verified in account settings.','请输入您此前在账号设置中验证过的邮箱。')}</p></div>
  {request.isSuccess?<p className="account-notice" role="status">{success}</p>:<form className="email-access-fields" onSubmit={submit}>
   {!action&&capabilities.data?.emailEnabled===false&&<p className="login-error" role="alert">{t('Email delivery is not configured. Contact the administrator. Existing accounts can still sign in.','邮件服务尚未配置，请联系管理员。已有账号仍可正常登录。')}</p>}
   {!action&&mode==='register'&&<><label className="field-group"><span>{t('Display name','显示名称')}</span><input name="displayName" autoComplete="name" required maxLength={100} value={displayName} onChange={e=>setDisplayName(e.target.value)}/></label><label className="field-group"><span>{t('Username','用户名')}</span><input name="username" autoComplete="username" required minLength={3} maxLength={48} pattern="[a-zA-Z0-9][a-zA-Z0-9_.\-]{2,47}" value={username} onChange={e=>setUsername(e.target.value)}/></label><p className="login-help">{t('3–48 letters, numbers, dots, underscores or hyphens.','3–48 位字母、数字、点、下划线或连字符。')}</p></>}
   {!action&&<label className="field-group"><span>{t('Email','邮箱')}</span><input name="email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>}
   {action&&action.purpose!=='bind'&&<><label className="field-group"><span>{t('New password','新密码')}</span><span className="password-field"><input type={showPassword?'text':'password'} autoComplete="new-password" required minLength={12} maxLength={256} value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" aria-label={showPassword?t('Hide new password','隐藏新密码'):t('Show new password','显示新密码')} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}</button></span></label><label className="field-group"><span>{t('Confirm password','确认密码')}</span><span className="password-field"><input type={showConfirm?'text':'password'} autoComplete="new-password" required minLength={12} maxLength={256} value={confirm} onChange={e=>setConfirm(e.target.value)}/><button type="button" aria-label={showConfirm?t('Hide confirmed password','隐藏确认密码'):t('Show confirmed password','显示确认密码')} onClick={()=>setShowConfirm(v=>!v)}>{showConfirm?<EyeOff size={17}/>:<Eye size={17}/>}</button></span></label></>}
   {request.isError&&<p className="login-error" role="alert">{accountMessage(request.error,language)}</p>}
   <button className="button button-primary login-submit" disabled={request.isPending||(!action&&capabilities.data?.emailEnabled===false)}>{request.isPending?t('Please wait…','请稍候…'):action?title:mode==='register'?t('Send verification email','发送验证邮件'):t('Send reset link','发送重置链接')}</button>
  </form>}
  <div className="login-mode-switch">{request.isSuccess&&!action&&<button type="button" onClick={()=>request.reset()}>{t('Send again','重新发送')}</button>}<button type="button" onClick={onBack}>{t('Back to sign in','返回登录')}</button></div>
  {!action&&<p className="login-help">{t('Links expire after 30 minutes for registration and 15 minutes for password reset. You can submit this form again to resend.','注册链接 30 分钟内有效，密码重置链接 15 分钟内有效。未收到时可重新提交发送。')}</p>}
 </div>;
}
