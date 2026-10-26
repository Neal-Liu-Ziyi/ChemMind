import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {LocaleProvider} from '../src/v2/localization';
import {RecommendationPanel} from '../src/v2/RecommendationPanel';
import {ResearchSchemeCard} from '../src/v2/ResearchSchemeCard';
import {RecommendationCollectionPanel} from '../src/v2/RecommendationCollectionPanel';
import '../src/v2/styles.css';
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><LocaleProvider interfaceLanguage="zh" conversationLanguage="zh"><main style={{maxWidth:1100,margin:'20px auto',padding:12}}><p>软件界面测试数据，不是化学实验结果</p>{new URLSearchParams(location.search).has('collection')?<RecommendationCollectionPanel projectId="P" anchorId="J" initialScope={new URLSearchParams(location.search).has('select')?'project':'conversation'} purpose={new URLSearchParams(location.search).has('select')?'scheme-selection':undefined}/>:new URLSearchParams(location.search).has('scheme')?<ResearchSchemeCard projectId="P" schemeId="S" editable/>:<RecommendationPanel projectId="P" originId="E" kind="exploration"/>}</main></LocaleProvider></QueryClientProvider>);
