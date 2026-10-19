import test from 'node:test';
import assert from 'node:assert/strict';
import {formatProjectResearchReport,savedResearchFindings} from '../src/services/project-research-report.mjs';

const job=(id,result,extra={})=>({id,state:'completed',updatedAt:'2026-10-19T00:00:00Z',message:'中间提问不应出现在下载文件中',result:{kind:'research',answer:'已保存的化学判断',citations:[],...result},...extra});
const base={project:{id:'P',name:'两组分反应'},brief:{fields:{question:{value:'研究两组分反应',basis:'user-stated'},constraints:{value:'不确定信息',basis:'unknown'}}}};

test('existing findings download without any scheme or new research and omit setup/clarification turns',()=>{
 const jobs=[job('a',{answer:'文献已有条件 [S1]',researchNotes:'主要证据尚需后续实验验证',citations:[{id:'S1',title:'原始文献',url:'https://example.org/paper',pageNumber:2,kind:'full-text'}]}),
  job('setup',{kind:'intake',answer:'请填写研究目标'}),job('clarify',{kind:'answer',scopeClarification:true,answer:'需要更多固定组分信息'}),
  job('legacy',{kind:'answer',answer:'开始前需要明确：固定组分的具体身份'}),job('queued',{answer:'未完成的临时回答'},{state:'running'})];
 const report=formatProjectResearchReport({...base,jobs});
 assert.equal(report.recordCount,1);assert.match(report.markdown,/文献已有条件 \[S1\]/);assert.match(report.markdown,/原始文献.*p\. 2/);assert.match(report.markdown,/主要证据尚需后续实验验证/);
 for(const forbidden of ['中间提问不应','请填写研究目标','需要更多固定组分信息','开始前需要明确','未完成的临时回答','不确定信息'])assert.ok(!report.markdown.includes(forbidden),forbidden);
 assert.equal(report.filename,'两组分反应-research-summary');
 const linked=formatProjectResearchReport({...base,jobs:[job('local',{citations:[{id:'S1',title:'项目文献',url:'/api/projects/P/literature/D/file'}]})]},'zh','https://research.example.org');
 assert.match(linked.markdown,/\[查看来源\]\(https:\/\/research.example.org\/api\/projects\/P\/literature\/D\/file\)/);
});

test('deduplicates repeated answers, keeps distinct evidence and embeds only saved structures',()=>{
 const svg='<svg xmlns="http://www.w3.org/2000/svg"><text>CCO</text></svg>';
 const first=job('first',{answer:'候选仍待验证',reactionCandidates:[{title:'乙醇候选',reactants:[],product:{name:'乙醇',canonicalSmiles:'CCO',svg},uncertainties:['反应未验证']}]});
 const report=formatProjectResearchReport({...base,jobs:[first,{...first,id:'duplicate'},job('distinct',{answer:'候选仍待验证',citations:[{id:'S1',title:'不同依据',url:'javascript:alert(1)'}]})]});
 assert.equal(report.recordCount,2);assert.equal(report.figures.length,1);assert.equal(report.figures[0].svg,svg);assert.match(report.markdown,/SMILES: CCO/);assert.match(report.markdown,/反应未验证/);assert.ok(!report.markdown.includes('javascript:'));
 assert.equal(savedResearchFindings([first,{...first,id:'newer'}])[0].id,'newer');
});

test('background-only and partial reports still download without asking for missing parameters',()=>{
 const empty=formatProjectResearchReport({...base,jobs:[]});assert.match(empty.markdown,/研究两组分反应/);assert.match(empty.markdown,/尚无已保存的实质分析/);
 const partial=formatProjectResearchReport({...base,jobs:[job('partial',{answer:'保留的阶段分析'},{state:'failed'})]},'en');
 assert.match(partial.markdown,/Partial saved result/);assert.match(partial.markdown,/保留的阶段分析/);assert.equal(partial.language,'en');
});
