import {initializeDatabase,closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {updateChunkIndexProgress} from '../apps/api/src/repositories/chunk-dense-repository.mjs';
import {runChunkIndexTick,getChunkDenseStatus} from '../apps/api/src/services/chunk-dense-service.mjs';
const projectId=process.argv[2];if(!projectId)throw new Error('Usage: node --env-file-if-exists=.env scripts/build-chunk-index.mjs PROJECT_ID');
try{await initializeDatabase();await runChunkIndexTick({projectId,progress:async(job,profile,state)=>{await updateChunkIndexProgress(job,profile,state);if(state.indexed%64===0)console.log(JSON.stringify({indexed:state.indexed,total:state.total,skipped:state.skipped}));}});const status=await getChunkDenseStatus(projectId);console.log(JSON.stringify(status));if(status.state==='failed')process.exitCode=1;}finally{await closeDatabase();}
