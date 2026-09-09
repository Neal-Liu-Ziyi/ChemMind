import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {LocaleProvider} from '../src/v2/localization';
import {LiteratureAcquisitionDesk} from '../src/v2/LiteratureAcquisitionDesk';
import '../src/v2/literature-acquisition.css';
const folder=await (await navigator.storage.getDirectory()).getDirectoryHandle('test-papers',{create:true});
const write=async(name:string,text:string)=>{const file=await folder.getFileHandle(name,{create:true}),stream=await file.createWritable();await stream.write(text);await stream.close();};
try{await folder.getFileHandle('existing.pdf');}catch{await write('existing.pdf','%PDF existing %%EOF');}
Object.defineProperty(window,'showDirectoryPicker',{value:async()=>folder,configurable:true});
const realFetch=window.fetch.bind(window);
window.fetch=async(input,options)=>{
  if(String(input).includes('/download-inbox')){
    const count=Number(sessionStorage.getItem('inbox-test-posts')||0)+1;sessionStorage.setItem('inbox-test-posts',String(count));
    document.getElementById('posts')!.textContent=String(count);
    return new Response(JSON.stringify({state:'imported',documentId:'fixture-paper',documentStatus:'ready'}),{headers:{'Content-Type':'application/json'}});
  }
  if(String(input).includes('/literature-acquisitions'))return new Response(JSON.stringify({tasks:[]}),{headers:{'Content-Type':'application/json'}});
  return realFetch(input,options);
};
function Preview(){const [project,setProject]=useState('fixture');return <main style={{maxWidth:920,margin:'30px auto',fontFamily:'sans-serif'}}><h1>下载收件夹验证</h1><p>导入次数：<span id="posts">{sessionStorage.getItem('inbox-test-posts')||'0'}</span></p><button onClick={()=>void write('new.pdf','%PDF unfinished')}>模拟下载中</button><button onClick={()=>void write('new.pdf','%PDF complete %%EOF')}>模拟下载完成</button><button onClick={()=>setProject('other')}>切换项目</button><LiteratureAcquisitionDesk compact key={project} projectId={project} editable/></main>;}
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient()}><LocaleProvider interfaceLanguage="zh" conversationLanguage="zh"><Preview/></LocaleProvider></QueryClientProvider>);
