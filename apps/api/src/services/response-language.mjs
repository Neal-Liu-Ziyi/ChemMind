// Explicit UI preferences win; Auto follows the current researcher message.
export function resolveResponseLanguage(preference,message){
 if(preference==='en'||preference==='zh')return preference;
 return /\p{Script=Han}/u.test(String(message||''))?'zh':'en';
}
