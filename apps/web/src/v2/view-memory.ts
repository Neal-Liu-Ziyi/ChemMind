import {useLayoutEffect,useMemo,useRef,useState,type Dispatch,type SetStateAction,type RefObject} from 'react';
import {useAuth} from './AuthGate';

const prefix='auto-r-view-v1:';
function read<T>(key:string,fallback:T):T {try{const saved=JSON.parse(sessionStorage.getItem(key)||'null');return saved&&Date.now()-saved.at<7*86400000?saved.value:fallback;}catch{return fallback;}}
function write(key:string,value:unknown){try{sessionStorage.setItem(key,JSON.stringify({at:Date.now(),value}));}catch{/* Storage can be unavailable or full; navigation still works. */}}

// Browser-tab and account scoped. This stores view choices, never form secrets.
export function useViewState<T>(key:string,initial:T):[T,Dispatch<SetStateAction<T>>]{
 const {username}=useAuth(),storageKey=prefix+JSON.stringify([username,key]);
 const initialRef=useRef(initial),cached=useMemo(()=>read(storageKey,initialRef.current),[storageKey]);
 const [state,setState]=useState({key:storageKey,value:cached});
 const value=state.key===storageKey?state.value:cached;
 const setValue:Dispatch<SetStateAction<T>>=next=>setState(previous=>{
  const before=previous.key===storageKey?previous.value:cached,value=typeof next==='function'?(next as (v:T)=>T)(before):next;
  write(storageKey,value);return {key:storageKey,value};
 });
 return [value,setValue];
}

type Position={top:number;anchor?:string;offset?:number;details:Record<string,boolean>};
const anchorSelector='[data-view-anchor], [id^="chat-"]';
const anchorId=(el:Element)=>el.getAttribute('data-view-anchor')||el.id;

export function useScrollMemory(ref:RefObject<HTMLElement|null>,key:string,ready:boolean,windowScroll=false){
 const {username}=useAuth(),storageKey=prefix+JSON.stringify([username,'scroll',key]);
 const saved=useMemo(()=>read<Position|null>(storageKey,null),[storageKey]);
 const restoring=useRef(!!saved);
 useLayoutEffect(()=>{
  const root=ref.current;restoring.current=!!saved;
  if(!root||!ready)return;
  const target=windowScroll?document.documentElement:root;
  const scrollTop=()=>windowScroll?window.scrollY:target.scrollTop;
  const origin=()=>windowScroll?0:root.getBoundingClientRect().top;
  const scrollTo=(top:number)=>{if(windowScroll)window.scrollTo({top,behavior:'instant'});else target.scrollTo({top,behavior:'instant'});};
  let frame=0,saveFrame=0,alive=true;
  const previousRestoration=window.history.scrollRestoration;
  if(windowScroll)window.history.scrollRestoration='manual';
  const details=()=>{
   const counters=new Map<string,number>();
   return [...root.querySelectorAll('details')].map(el=>{
    const parent=el.closest(anchorSelector),scope=parent?anchorId(parent):'page';
    const base=scope+'|'+(el.querySelector(':scope > summary')?.textContent||'').trim();
    const index=counters.get(base)||0;counters.set(base,index+1);return {el,key:base+'|'+index};
   });
  };
  const save=()=>{
   if(!alive||restoring.current)return;
   const top=scrollTop(),anchors=[...root.querySelectorAll(anchorSelector)];
   const anchor=anchors.filter(el=>el.getBoundingClientRect().top<=origin()+20).at(-1);
   write(storageKey,{top,anchor:anchor?anchorId(anchor):undefined,offset:anchor?anchor.getBoundingClientRect().top-origin():undefined,details:Object.fromEntries(details().map(({el,key})=>[key,el.open]))});
  };
  const restore=()=>{
   frame=0;if(!alive||!restoring.current||!saved)return;
   for(const {el,key} of details())if(typeof saved.details?.[key]==='boolean'&&el.open!==saved.details[key])el.open=saved.details[key];
   const anchor=[...root.querySelectorAll(anchorSelector)].find(el=>anchorId(el)===saved.anchor);
   const top=anchor&&Number.isFinite(saved.offset)?scrollTop()+anchor.getBoundingClientRect().top-origin()-saved.offset!:saved.top;
   if(Number.isFinite(top)&&Math.abs(scrollTop()-top)>1)scrollTo(Math.max(0,top));
  };
  const schedule=()=>{if(restoring.current&&!frame)frame=requestAnimationFrame(restore);};
  const userAction=()=>{restoring.current=false;cancelAnimationFrame(frame);frame=0;};
  const onKey=(event:KeyboardEvent)=>{if(['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' ','Tab','Enter'].includes(event.key))userAction();};
  const saveSoon=()=>{if(!saveFrame)saveFrame=requestAnimationFrame(()=>{saveFrame=0;save();});};
  const scroller=windowScroll?window:root;
  scroller.addEventListener('scroll',saveSoon,{passive:true});
  root.addEventListener('toggle',saveSoon,true);
  for(const event of ['wheel','touchstart','pointerdown'])root.addEventListener(event,userAction,{passive:true});
  root.addEventListener('keydown',onKey);
  window.addEventListener('pagehide',save);window.addEventListener('beforeunload',save);
  const resize=new ResizeObserver(schedule),mutation=new MutationObserver(()=>{observeChildren();schedule();});
  const observed=new WeakSet<Element>();
  const observeChildren=()=>{for(const el of [root,...root.querySelectorAll(':scope > *, [data-view-anchor], [id^="chat-"]')])if(!observed.has(el)){observed.add(el);resize.observe(el);}};
  observeChildren();mutation.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});
  restore();
  return ()=>{save();alive=false;cancelAnimationFrame(frame);cancelAnimationFrame(saveFrame);resize.disconnect();mutation.disconnect();scroller.removeEventListener('scroll',saveSoon);root.removeEventListener('toggle',saveSoon,true);for(const event of ['wheel','touchstart','pointerdown'])root.removeEventListener(event,userAction);root.removeEventListener('keydown',onKey);window.removeEventListener('pagehide',save);window.removeEventListener('beforeunload',save);if(windowScroll)window.history.scrollRestoration=previousRestoration;};
 },[storageKey,ready,windowScroll,ref,saved]);
 return {restoring,hasSavedPosition:!!saved};
}
