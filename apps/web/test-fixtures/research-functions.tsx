import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {LocaleProvider} from '../src/v2/localization';
import {ResearchChatPage} from '../src/v2/ResearchChatPage';
import '../src/v2/research-chat.css';
const empty=new URLSearchParams(location.search).has('empty');
const data={sessionId:'fixture-session',sessions:[{id:'fixture-session'}],jobs:[] as any[],files:[],documents:empty?[]:[{id:'D',title:'Imported catalyst study',doi:'10.1234/study',status:'ready',pageCount:3}],legacyMessages:[],intake:{mode:'started',version:1,fields:{}},researchNotes:''};
window.fetch=async(input,options)=>{
  const url=String(input);
  if(options?.method==='POST'&&url.endsWith('/chat')){
    const payload=JSON.parse(String(options.body));sessionStorage.setItem('function-request',JSON.stringify(payload));
    const job={...payload,id:'CHAT-fixture',projectId:'fixture',state:'queued',phase:'queued',sequence:1,progress:{},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};data.jobs.push(job);
    return new Response(JSON.stringify(job));
  }
  return new Response(JSON.stringify(url.endsWith('/activities')?{activities:[],counts:{}}:url.includes('/activities/')?{activity:{state:'queued',elapsedMs:0},events:[],modelCalls:[],warnings:[]}:url.includes('literature-acquisitions')?{tasks:[]}:url.endsWith('/chat/sessions')?{sessions:data.sessions}:data),{headers:{'Content-Type':'application/json'}});
};
const project={id:'fixture',name:'苯甲酸乙酯合成条件优化',programId:'program',status:'active',mode:'research'} as any;
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><LocaleProvider interfaceLanguage="zh" conversationLanguage="zh"><MemoryRouter><ResearchChatPage project={project}/></MemoryRouter></LocaleProvider></QueryClientProvider>);
