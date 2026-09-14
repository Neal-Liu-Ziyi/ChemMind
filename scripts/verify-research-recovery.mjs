import {readResearchAcceptanceSnapshot} from '../apps/api/src/repositories/research-acceptance-repository.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
const [projectId,challenge]=process.argv.slice(2);
try{
 if(!projectId||!challenge)throw new Error('Project and challenge are required');
 const snapshot=await readResearchAcceptanceSnapshot(projectId);
 console.log(JSON.stringify({version:'research-persistence-verifier-v1',projectId,challenge,snapshotHash:snapshot.snapshotHash,processId:process.pid}));
}finally{await closeDatabase();}
