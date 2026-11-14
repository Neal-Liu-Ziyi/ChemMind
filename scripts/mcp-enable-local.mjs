// Explicit deployment step: connect the bundled service, never third-party endpoints.
import {enableLocalAnalysis} from '../apps/api/src/services/mcp-setup.mjs';
import {projects} from '../apps/api/src/repositories/mcp-repository.mjs';
import {adminPrincipal} from '../apps/api/src/services/mcp-policy.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
const args=process.argv.slice(2),principal=adminPrincipal(process.env.AUTO_R_LOGIN_USERNAME||'researcher1');
try{
 const available=await projects(principal);
 const selected=args.includes('--all')?available:available.filter(p=>args.includes(p.id));
 if(!selected.length)throw new Error('Specify --all for current active research projects, or explicit project IDs.');
 for(const p of selected){const c=await enableLocalAnalysis(principal,p.id);console.log(JSON.stringify({project:p.name,projectId:p.id,connectionId:c.id,status:c.status,automaticTools:Object.keys(c.approvals).filter(k=>c.approvals[k].automatic)}));}
}finally{await closeDatabase();}
