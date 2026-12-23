import {accountError,checkRequestOrigin} from './account-security.mjs';
export function checkAccountAccess(req,url,user){
 checkRequestOrigin(req);
 if(user.mustChangePassword)throw accountError('PASSWORD_CHANGE_REQUIRED',403);
 if(user.role==='admin')return;
 const path=url.pathname;
 // Host desktop actions and platform-wide SMTP email delivery remain administrator-only.
 if(path==='/api/system/storage/open'||path.startsWith('/api/settings/email-delivery'))throw accountError('ADMIN_REQUIRED',403);
}
