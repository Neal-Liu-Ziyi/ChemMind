import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {LocaleProvider} from '../src/v2/localization';
import {SubstrateExplorationCard,type SubstrateCandidate} from '../src/v2/SubstrateExplorationCard';
const lang=new URLSearchParams(location.search).get('lang')==='en'?'en':'zh';
function Fixture(){const [selected,setSelected]=useState<SubstrateCandidate|null>(null);return <main style={{maxWidth:1100,margin:'auto'}}><SubstrateExplorationCard projectId="P" runId="R" editable onSelect={setSelected}/><output aria-label="Selected molecule">{selected?`${selected.id}: ${selected.name}`:''}</output></main>;}
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><LocaleProvider interfaceLanguage={lang} conversationLanguage={lang}><Fixture/></LocaleProvider></QueryClientProvider>);
