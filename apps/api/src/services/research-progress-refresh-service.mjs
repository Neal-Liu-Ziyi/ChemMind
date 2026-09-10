import {refreshNextResearchProgress} from '../repositories/research-progress-repository.mjs';

export function startResearchProgressLoop(){
  let stopped=false,busy=false;
  const tick=async()=>{
    if(stopped||busy)return;
    busy=true;
    try{for(let i=0;i<10&&!stopped;i++)if(!await refreshNextResearchProgress())break;}
    catch(error){console.error('Research progress refresh failed; queued update retained:',error.code||error.name);}
    finally{busy=false;}
  };
  const timer=setInterval(tick,5000);
  timer.unref();
  void tick();
  return ()=>{stopped=true;clearInterval(timer);};
}
