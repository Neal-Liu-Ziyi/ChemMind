import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {BrowserRouter} from 'react-router-dom';
import {LocaleProvider} from '../src/v2/localization';
import {ResearchDirectionSuggestions} from '../src/v2/ResearchDirectionSuggestions';
const lang=new URLSearchParams(location.search).get('lang')==='en'?'en':'zh';
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><BrowserRouter basename="/v2"><LocaleProvider interfaceLanguage={lang} conversationLanguage={lang}><main style={{maxWidth:1000,margin:'auto'}}><ResearchDirectionSuggestions projectId="P" editable/></main></LocaleProvider></BrowserRouter></QueryClientProvider>);
