import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {LocaleProvider} from '../src/v2/localization';
import {CitationMarkdown} from '../src/v2/CitationMarkdown';
import {CitationEvidencePreview} from '../src/v2/CitationEvidencePreview';
import {LiteratureNumbers} from '../src/v2/ChatLiteratureSummary';
import {DialogShell} from '../src/v2/LiteratureWorkspace';
import type {ChatCitation} from '../src/v2/research-chat-api';
import '../src/v2/styles.css';
import '../src/v2/research-chat.css';
const citation=JSON.parse(sessionStorage.getItem('citation-fixture')||'null')||{id:'S13',documentId:'D',title:'Catalyst reuse study',kind:'full-text',pageNumber:1,url:'/api/projects/fixture/literature/D/file#page=1'};
const answer=sessionStorage.getItem('citation-text-fixture')||'S13 (p.1) reports a decline after reuse. [S13]\n\n`S13` is a code literal.';
function Preview(){const [selected,setSelected]=useState<ChatCitation|null>(null);return <main style={{padding:24}}><LiteratureNumbers counts={{candidates:26,acquired:0,pages:30}} imported/><CitationMarkdown text={answer} citations={[citation]} onPreview={setSelected}/>{selected&&<DialogShell title={selected.title} kicker="引用原文" onClose={()=>setSelected(null)} wide><CitationEvidencePreview projectId="fixture" jobId="answer-quote" citation={selected}/></DialogShell>}</main>;}
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient()}><LocaleProvider interfaceLanguage="zh" conversationLanguage="zh"><Preview/></LocaleProvider></QueryClientProvider>);
