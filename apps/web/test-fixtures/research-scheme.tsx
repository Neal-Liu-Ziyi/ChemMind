import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {LocaleProvider} from '../src/v2/localization';
import {ResearchSchemeCard} from '../src/v2/ResearchSchemeCard';
const lang=new URLSearchParams(location.search).get('lang')==='en'?'en':'zh';
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><LocaleProvider interfaceLanguage={lang} conversationLanguage={lang}><main style={{maxWidth:1060,margin:'auto'}}><ResearchSchemeCard projectId="P" schemeId="SCHEME-TEST" editable/></main></LocaleProvider></QueryClientProvider>);
