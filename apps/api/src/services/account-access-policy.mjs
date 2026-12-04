import {accountError,checkRequestOrigin} from './account-security.mjs';
export function checkAccountAccess(req,url,user){
 checkRequestOrigin(req);
 if(user.mustChangePassword)throw accountError('PASSWORD_CHANGE_REQUIRED',403);
 if(user.role==='admin')return;
 const path=url.pathname;
 // These endpoints configure the shared host or its provider credentials.
 if(path.startsWith('/api/settings/model-provider')||path==='/api/system/storage/open'||path==='/api/procurement-settings'||
   /^\/api\/agent\//.test(path)&&!['GET','HEAD'].includes(req.method)&&path!=='/api/agent/user-preferences')throw accountError('ADMIN_REQUIRED',403);
}
