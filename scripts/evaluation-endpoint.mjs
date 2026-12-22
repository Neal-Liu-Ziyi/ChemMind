// A live evaluation requires a second, explicit destination in addition to the model settings.
export function evaluationDestination(env=process.env){
  const approved=String(env.CHEMMIND_EVALUATION_BASE_URL||'').trim().replace(/\/+$/,'');
  return function checkDestination(){
    const configured=String(env.MODELING_AI_BASE_URL||'').trim().replace(/\/+$/,'');
    if(!approved||configured!==approved||!URL.canParse(approved))
      throw new Error('Set CHEMMIND_EVALUATION_BASE_URL to the exact approved HTTPS provider base URL.');
    const url=new URL(approved);
    if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)
      throw new Error('Evaluation requires an HTTPS URL without credentials, query or fragment.');
  };
}
