import {withTransaction} from './database.mjs';
import {currentProjectChunks} from './chunk-dense-repository.mjs';
import {networkDocument,networkOptions} from '../services/literature-network.mjs';

export async function loadLiteratureNetworkCorpus(projectId,input={}) {
  const options=networkOptions(input);
  return withTransaction(async client=>{
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    const project=(await client.query('SELECT id,name,status,mode FROM projects WHERE id=$1',[projectId])).rows[0];
    if(!project)throw new Error('Project not found');
    if(project.status!=='active'||project.mode==='public-sandbox')throw new Error('请选择当前有效的研究项目。');
    const docs=(await client.query(`SELECT d.id,d.title,d.doi,d.sha256 FROM project_literature_links l
      JOIN projects p ON p.id=l.project_id JOIN literature_documents d ON d.id=l.document_id AND d.program_id=p.program_id
      WHERE l.project_id=$1 AND d.lifecycle_status='active' ORDER BY d.id`,[projectId])).rows;
    if(docs.length>1000)throw new Error('文献超过本次网络分析的 1000 篇上限，请先缩小项目范围。');
    const chunks=await currentProjectChunks(projectId,{},client),byDocument=new Map();
    for(const c of chunks){if(!byDocument.has(c.document_id))byDocument.set(c.document_id,[]);byDocument.get(c.document_id).push(c);}
    const extractionIds=[...new Set(chunks.map(c=>c.extraction_id))],byExtraction=new Map();
    const blocks=extractionIds.length?(await client.query(`SELECT id,extraction_id,kind,content,section_path,locators FROM literature_content_blocks WHERE extraction_id=ANY($1::text[]) ORDER BY extraction_id,ordinal`,[extractionIds])).rows:[];
    for(const block of blocks){if(!byExtraction.has(block.extraction_id))byExtraction.set(block.extraction_id,[]);byExtraction.get(block.extraction_id).push(block);}
    return {project,documents:docs.map(d=>{const rows=byDocument.get(d.id)||[];return networkDocument({...d,extractionId:rows[0]?.extraction_id,setId:rows[0]?.chunk_set_id},rows,options.scope,byExtraction.get(rows[0]?.extraction_id)||[]);})};
  });
}
