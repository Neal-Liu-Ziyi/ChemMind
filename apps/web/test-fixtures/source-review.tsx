import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {LocaleProvider} from '../src/v2/localization';
import {ExperimentSourceReview} from '../src/v2/ExperimentSourceReview';
import '../src/v2/styles.css';
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient()}><LocaleProvider interfaceLanguage="zh" conversationLanguage="zh"><ExperimentSourceReview projectId="P" versionId="V" editable/></LocaleProvider></QueryClientProvider>);
