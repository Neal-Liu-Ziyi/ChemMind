import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {LocaleProvider} from '../src/v2/localization';
import {ModelingPage} from '../src/v2/ModelingPage';
import type {Project} from '../src/v2/types';
import '../src/v2/styles.css';
const project={id:'P',name:'Synthetic modeling fixture',status:'active'} as Project;
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><LocaleProvider interfaceLanguage="zh" conversationLanguage="zh"><ModelingPage project={project}/></LocaleProvider></QueryClientProvider>);
