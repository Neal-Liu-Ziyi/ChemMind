// Build a local source-only archive from the reviewed index. Never push or rewrite refs.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const out=process.argv[2];
if(!out?.endsWith('.zip'))throw new Error('Usage: node scripts/build-public-source.mjs OUTPUT.zip');
const temporary=mkdtempSync(path.join(tmpdir(),'chemmind-source-'));
const env={...process.env,GIT_INDEX_FILE:path.join(temporary,'index')};
function git(args,options={}){
  return execFileSync('git',args,{cwd:root,env,encoding:'utf8',...options});
}
try{
  const tree=git(['write-tree'],{env:process.env}).trim();
  git(['read-tree',tree]);
  const files=git(['ls-files','-z']).split('\0').filter(Boolean);
  const omit=files.filter(p=>
    /(^|\/)(\.env(?:\..*)?|[^/]*_key\.txt|apikey\.txt|round2-source-manifest\.json)$/i.test(p)&&p!=='.env.example'||
    p.startsWith('docs/assets/chemmind-figure-')||
    p.startsWith('data/research/')&&p!=='data/research/README.md'||
    p.startsWith('runtime/')&&!p.endsWith('/.gitkeep'));
  if(omit.length)git(['update-index','--force-remove','-z','--stdin'],{input:omit.join('\0')+'\0'});
  const readme=git(['show',':README.md']).replace(/<!-- private-figure:start -->[\s\S]*?<!-- private-figure:end -->\n\n/g,'');
  if(/private-figure:|chemmind-figure-|condition-selection-traces\.xlsx/.test(readme))
    throw new Error('Review private research references in README.md');
  const blob=git(['hash-object','-w','--stdin'],{input:readme}).trim();
  git(['update-index','--cacheinfo',`100644,${blob},README.md`]);
  const unexpected=git(['ls-files','-z']).split('\0').filter(p=>
    /\.(?:xlsx?|csv|mnova|pdf|pem|key|sqlite3?|dump|zip|bak|docx?)$/i.test(p)&&
    !['tests/fixtures/mcp-experiments.csv','tests/fixtures/measurement-workbook.xlsx'].includes(p));
  if(unexpected.length)throw new Error(`Review non-source files before distribution: ${unexpected.join(', ')}`);
  const zip=git(['archive','--format=zip','--prefix=ChemMind/',git(['write-tree']).trim()],{encoding:'buffer',maxBuffer:128*1024*1024});
  writeFileSync(out,zip,{flag:'wx',mode:0o600});
  console.log(`Local archive: ${out} (${files.length-omit.length} files, no Git history).`);
}finally{
  rmSync(temporary,{recursive:true,force:true});
}
