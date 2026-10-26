import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {LocaleProvider} from '../src/v2/localization';
import {LiteratureNetworkPanel} from '../src/v2/LiteratureNetworkPanel';
import {SourcesPage} from '../src/v2/SourcesPage';
import {MemoryRouter} from 'react-router-dom';
import type {Project} from '../src/v2/types';
import '../src/v2/styles.css';
import '../src/v2/research-chat.css';
function SourcesFixture(){
  const [revision,setRevision]=useState(0),[projectId,setProjectId]=useState('P');
  const project:Project={id:projectId,programId:'G',programName:'Test',name:`Test project ${revision}`,objective:'Literature network test',mode:'private-research',status:'active',privacy:'private',researchMode:null,researchBriefStatus:null,researchBriefVersion:null,evidenceCount:0,hypothesisCount:0,literatureCount:0,experimentCount:0};
  return <MemoryRouter><button onClick={()=>setRevision(r=>r+1)}>刷新项目数据</button><button onClick={()=>setProjectId(id=>id==='P'?'P2':'P')}>切换测试项目</button><SourcesPage project={project}/></MemoryRouter>;
}
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient()}><LocaleProvider interfaceLanguage="zh" conversationLanguage="zh"><main style={{maxWidth:1100,margin:'20px auto',fontFamily:'sans-serif'}}>{new URLSearchParams(location.search).has('sources')?<SourcesFixture/>:<LiteratureNetworkPanel projectId="P"/>}</main></LocaleProvider></QueryClientProvider>);
