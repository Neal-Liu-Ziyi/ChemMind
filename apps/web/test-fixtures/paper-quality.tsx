import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {MemoryRouter} from 'react-router-dom';
import {LocaleProvider} from '../src/v2/localization';
import {EvaluationsPage} from '../src/v2/PaperQualityPage';
let current=JSON.parse(sessionStorage.getItem('quality-current')||'null');
window.fetch=async(input,init)=>{
 if(init?.method==='POST'){sessionStorage.setItem('quality-posts',String(Number(sessionStorage.getItem('quality-posts')||0)+1));current={id:'check-1',input_hash:'test-corpus',created_at:new Date().toISOString(),report:{status:'checked',documentCount:26,readyDocuments:26,pendingDocuments:[],examinedExcerpts:100,issues:[],regressions:[{id:'case',label:'哪些论文讨论失活？',status:'passed'}],externalModelCalls:0,overallRetrievalAccuracy:null,chemicalAccuracy:null}};sessionStorage.setItem('quality-current',JSON.stringify(current));return new Response(JSON.stringify(current));}
 return new Response(JSON.stringify({molecularEvaluation:JSON.parse(sessionStorage.getItem('molecular-quality')||'null'),runtimeStages:JSON.parse(sessionStorage.getItem('runtime-stages')||'null')||{stages:{import:{status:'completed',total:26,ready:26,pending:0},parsing:{status:'completed',total:26,ready:26,pending:0},chunking:{status:'completed',total:26,ready:26,pending:0},knowledgeCards:{status:'completed',total:26,ready:26,pending:0},relationshipChecks:{status:'completed',documents:26},vectorIndex:{status:'reported-separately'},currentReading:{status:'not-running',sourceUnits:0,tokens:0,channels:[],reason:'No current source-reading action is executing'}},scope:'fixture'},inputHash:'test-corpus',editable:true,preparation:{total:26,ready:26,pending:0},denseIndex:{state:'ready',model:'qwen3-embedding:0.6b',dimensions:1024,indexed:1568,total:1568},current,history:current?[{id:current.id,created_at:current.created_at,status:'checked'}]:[]}));
};
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><LocaleProvider interfaceLanguage="zh" conversationLanguage="zh"><MemoryRouter><EvaluationsPage project={{id:'P',name:'Test project',status:'active',mode:'research'} as any}/></MemoryRouter></LocaleProvider></QueryClientProvider>);
