import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {LocaleProvider} from '../src/v2/localization';
import {ResearchAutomationPanel} from '../src/v2/ResearchAutomationPanel';
const lang=new URLSearchParams(location.search).get('lang')==='zh'?'zh':'en';
const brief={version:1,canStart:true,fields:{objective:{value:'Fixture objective'},background:{value:'None'},constraints:{value:'No sulfur'}}};
createRoot(document.getElementById('root')!).render(<React.StrictMode><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><LocaleProvider interfaceLanguage={lang} conversationLanguage={lang}><main style={{maxWidth:850,margin:'20px auto',fontFamily:'Arial,sans-serif'}}><ResearchAutomationPanel projectId="fixture" intake={brief} editable onBrief={()=>{document.title='brief';}} onFiles={()=>{document.title='files';}} onResults={()=>{document.title='results';}}/></main></LocaleProvider></QueryClientProvider></React.StrictMode>);
