export function createServerShutdown({server,stoppers=[],closeDatabase,exit=code=>process.exit(code),log=message=>console.warn(message),graceMs=10000,cleanupMs=25000}){
 let started=false,finishing=false,exited=false,graceExpired=false,graceTimer,cleanupTimer,resolveDone;
 const completed=new Promise(resolve=>{resolveDone=resolve;});
 return function shutdown(){
  if(started)return completed;started=true;
  let stopFailed=false;
  const stopped=stoppers.map(stop=>{try{return Promise.resolve(stop()).catch(()=>{stopFailed=true;log('A background service did not stop cleanly.');});}catch{stopFailed=true;log('A background service did not stop cleanly.');return Promise.resolve();}});
  const end=(code,reason)=>{if(exited)return;exited=true;clearTimeout(graceTimer);clearTimeout(cleanupTimer);resolveDone({code,reason});exit(code);};
  const finish=async(code=0,reason='drained')=>{
   if(finishing)return;finishing=true;clearTimeout(graceTimer);
   cleanupTimer=setTimeout(()=>{log('Service cleanup timed out; unfinished tasks retain their recovery state.');end(1,'cleanup-timeout');},cleanupMs);
   try{await Promise.all(stopped);await closeDatabase();end(code||Number(stopFailed),reason);}catch{log('Database cleanup failed during shutdown.');end(1,'cleanup-failed');}
  };
  graceTimer=setTimeout(()=>{graceExpired=true;log('Closing remaining HTTP connections for shutdown.');try{server.closeAllConnections?.();}catch{}void finish(1,'connections-timeout');},graceMs);
  try{server.close(error=>void finish(graceExpired||error&&error.code!=='ERR_SERVER_NOT_RUNNING'?1:0,graceExpired?'connections-timeout':'drained'));}catch{void finish(1,'server-close-failed');}
  return completed;
 };
}
