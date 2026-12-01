import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {LocaleProvider} from '../src/v2/localization';
import {BayesianOptimizationPanel} from '../src/v2/BayesianOptimizationPanel';
import '../src/v2/mcp.css';
import '../src/v2/styles.css';
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><LocaleProvider interfaceLanguage="en" conversationLanguage="en"><main className="mcp-panel"><BayesianOptimizationPanel projectId="P"/></main></LocaleProvider></QueryClientProvider>);
