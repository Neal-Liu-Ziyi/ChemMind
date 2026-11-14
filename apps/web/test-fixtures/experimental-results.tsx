import React from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {LocaleProvider} from '../src/v2/localization';
import {ExperimentalResultsPanel} from '../src/v2/ExperimentalResultsPanel';
import '../src/v2/mcp.css';
createRoot(document.getElementById('root')!).render(<BrowserRouter><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><LocaleProvider interfaceLanguage="zh" conversationLanguage="zh"><main className="mcp-panel"><ExperimentalResultsPanel projectId="P"/></main></LocaleProvider></QueryClientProvider></BrowserRouter>);
