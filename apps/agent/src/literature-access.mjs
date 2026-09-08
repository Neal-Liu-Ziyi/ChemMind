// Keep access evidence attached to its own URL. A publisher's licence must not
// accidentally be assigned to a different repository copy during deduplication.
export function accessLocations(access={}) {
  const values=[access,...(access.locations||[])];
  const seen=new Set();
  return values.filter(location=>{
    const key=location.pdfUrl||location.bestUrl;
    if(!key||seen.has(key))return false;
    seen.add(key);return true;
  }).map(({locations,...location})=>location).slice(0,12);
}

export function mergeLiteratureAccess(left={},right={}) {
  const byUrl=new Map();
  for(const location of [...accessLocations(left),...accessLocations(right)]){
    const key=location.pdfUrl||location.bestUrl;
    const previous=byUrl.get(key);
    if(!previous||location.status==='open'&&previous.status!=='open'||!previous.license&&location.license||location.status===previous.status&&location.license&&location.source==='unpaywall')byUrl.set(key,location);
  }
  const rank=location=>(location.pdfUrl?0:10)+(location.status==='open'?0:location.status==='closed'?8:4)+(location.license?0:1);
  const locations=[...byUrl.values()].sort((a,b)=>rank(a)-rank(b)).slice(0,12);
  return {...(locations[0]||left),locations};
}
