export interface AccountUser {
 id:string; username:string; displayName:string; email:string; role:'admin'|'researcher'; status:'active'|'disabled';
 emailVerified?:boolean; emailVerifiedAt?:string|null; createdAt:string; lastLoginAt:string|null; mustChangePassword:boolean; passwordChangeReason?:'initial-password'|'administrator-reset'|null;
}
export interface AccountSession {authenticated:boolean;user:AccountUser|null}
export async function accountRequest<T>(path:string,method='GET',input?:unknown):Promise<T>{
 const response=await fetch(`/api/auth/${path}`,{method,credentials:'same-origin',headers:input?{'Content-Type':'application/json'}:undefined,body:input?JSON.stringify(input):undefined});
 const body=await response.json();
 if(!response.ok){if(response.status===401&&body.code==='AUTHENTICATION_REQUIRED')window.dispatchEvent(new Event('auto-r:auth-required'));throw new Error(body.code||body.error||'REQUEST_FAILED');}
 return body;
}
const errors:Record<string,[string,string]>={
 INVALID_USERNAME:['Use 3–48 characters: letters, numbers, dots, underscores or hyphens.','用户名使用 3–48 位字母、数字、点、下划线或连字符。'],
 INVALID_DISPLAY_NAME:['Enter a display name of up to 100 characters.','请填写不超过 100 字的显示名称。'],
 INVALID_EMAIL:['Enter a valid email address.','请填写有效邮箱。'],
 EMAIL_NOT_CONFIGURED:['Email delivery is not configured. Contact the administrator.','邮件服务尚未配置，请联系管理员。'],
 EMAIL_DELIVERY_FAILED:['Email could not be sent. Please try again later.','邮件发送失败，请稍后重试。'],
 EMAIL_TAKEN:['This email is already bound to an account.','此邮箱已绑定其他账号。'],
 EMAIL_ALREADY_VERIFIED:['This email is already verified.','此邮箱已经验证。'],
 EMAIL_VERIFICATION_REQUIRED:['Use email verification to change your email.','请通过邮箱验证流程更换邮箱。'],
 EMAIL_LINK_INVALID:['This link expired or was already used. Request a new email.','链接已过期、已使用或账号状态已变化，请重新申请邮件。'],
 PASSWORD_LENGTH:['Use a password between 12 and 256 characters.','密码长度为 12–256 位。'],
 PASSWORD_MISMATCH:['The passwords do not match.','两次密码不一致。'],
 USERNAME_TAKEN:['This username is already registered.','该用户名已被注册。'],
 INVALID_CREDENTIALS:['Incorrect username or password, or this account is disabled.','用户名或密码不正确，或账号已停用。'],
 PASSWORD_UNCHANGED:['Choose a password different from the current password.','新密码不能与当前密码相同。'],
 CURRENT_PASSWORD_INCORRECT:['The current password is incorrect.','当前密码不正确。'],
 LAST_ADMIN:['Keep at least one active administrator.','至少需要保留一名启用中的管理员。'],
 ADMIN_REQUIRED:['Only administrators can perform this action.','此操作仅限管理员。'],
 ACCOUNT_CHANGED:['Your account changed. Please sign in again.','账号信息已变化，请重新登录。'],
 RATE_LIMITED:['Too many attempts. Please try again later.','尝试次数过多，请稍后重试。'],
 ORIGIN_NOT_ALLOWED:['This request could not be verified. Reopen ChemMind and try again.','无法验证请求来源，请重新打开 ChemMind 后重试。'],
 AUTHENTICATION_REQUIRED:['Please sign in again.','请重新登录。'],
 PASSWORD_CHANGE_REQUIRED:['Please change your temporary password first.','请先修改临时密码。']
};
export function accountMessage(error:unknown,language:string){
 const code=error instanceof Error?error.message:'';
 return errors[code]?.[language==='zh'?1:0]||(language==='zh'?'操作未完成，请稍后重试。':'The action could not be completed. Please try again.');
}
