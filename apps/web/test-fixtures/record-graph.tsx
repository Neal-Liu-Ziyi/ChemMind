import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {LocaleProvider} from '../src/v2/localization';
import {WorkspaceRecordGraph} from '../src/v2/WorkspaceRecordGraph';
import '../src/v2/styles.css';
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient()}><LocaleProvider interfaceLanguage="zh" conversationLanguage="zh"><WorkspaceRecordGraph projectId="P" initialSnapshotId={new URLSearchParams(location.search).get('snapshot')||''}/></LocaleProvider></QueryClientProvider>);
