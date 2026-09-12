import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {LocaleProvider} from '../src/v2/localization';
import {ProgramGraphLandscapePanel} from '../src/v2/ProgramGraphLandscapePanel';
window.fetch=async()=>new Response(JSON.stringify({summaries:[{id:'SUMMARY',programId:'P',projectIds:['PROJECT'],nodeIds:['NODE'],edgeIds:[],sourceRefs:['SOURCE'],effectiveStatus:'awaiting-review',requiresRefresh:true,verificationHash:'synthetic-hash',verification:{status:'passed'},summary:{version:'synthetic-historical-policy',title:'Synthetic graph inventory',inventory:[],relationships:[],conflicts:[],unknowns:[],plannedTargets:[{nodeId:'NODE',label:'Synthetic planned target'}]},decision:null}]}));
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><LocaleProvider interfaceLanguage="zh" conversationLanguage="zh"><ProgramGraphLandscapePanel program={{id:'P',name:'Fixture',status:'active'} as any} projects={[]}/></LocaleProvider></QueryClientProvider>);
