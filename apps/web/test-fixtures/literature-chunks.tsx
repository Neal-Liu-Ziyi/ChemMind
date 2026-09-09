import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {LocaleProvider} from '../src/v2/localization';
import {LiteratureChunkPreview} from '../src/v2/LiteratureChunkPreview';
import '../src/v2/literature-acquisition.css';
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient()}><LocaleProvider interfaceLanguage="zh" conversationLanguage="zh"><main style={{maxWidth:720,margin:'20px auto',fontFamily:'sans-serif'}}><LiteratureChunkPreview projectId="P" documentId="D" extractionId="E" editable/></main></LocaleProvider></QueryClientProvider>);
