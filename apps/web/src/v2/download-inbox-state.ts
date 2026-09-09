export interface InboxFile {name:string;size:number;lastModified:number}
export interface InboxObservation {signature:string;seenAt:number;stable:boolean}
export const inboxSignature=(file:InboxFile)=>`${file.name}:${file.size}:${file.lastModified}`;
export function observeInboxFile(file:InboxFile,previous:InboxObservation|undefined,now:number):InboxObservation {
  const signature=inboxSignature(file);
  return {signature,seenAt:previous?.signature===signature?previous.seenAt:now,stable:!!previous&&previous.signature===signature&&now-previous.seenAt>=3000};
}
export function inboxEligible(file:InboxFile,baseline:Set<string>,finished:Set<string>) {
  return /\.pdf$/i.test(file.name)&&file.size>0&&file.size<=25*1024*1024&&!baseline.has(inboxSignature(file))&&!finished.has(inboxSignature(file));
}
