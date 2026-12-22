import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {AuthGate,useAuth} from '../src/v2/AuthGate';
import {AccountDialog} from '../src/v2/AccountDialog';
import '../src/v2/styles.css';
function Workspace(){const auth=useAuth(),[show,setShow]=useState(false);return <main><button onClick={()=>setShow(true)}>Your account</button><button onClick={()=>void auth.logout()}>Sign out</button>{show&&<AccountDialog language="en" onClose={()=>setShow(false)}/>}</main>;}
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><AuthGate><Workspace/></AuthGate></QueryClientProvider>);
