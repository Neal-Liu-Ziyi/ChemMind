import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {AuthGate} from '../src/v2/AuthGate';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {LocaleProvider} from '../src/v2/localization';
import {SettingsDialog} from '../src/v2/SettingsDialog';
import '../src/v2/styles.css';
createRoot(document.getElementById('root')!).render(
 <QueryClientProvider client={new QueryClient()}>
  <MemoryRouter><AuthGate><LocaleProvider interfaceLanguage="zh" conversationLanguage="zh">
   <SettingsDialog textSize="standard" onTextSize={()=>{}} interfaceLanguage="zh" onInterfaceLanguage={()=>{}} conversationLanguage="zh" onConversationLanguage={()=>{}} onClose={()=>{}}/>
  </LocaleProvider></AuthGate></MemoryRouter>
 </QueryClientProvider>
);
