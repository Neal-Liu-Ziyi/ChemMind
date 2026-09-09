export function parserFailure({timedOut=false,outputExceeded=false,aborted=false,signal=null,exitCode=null,stderr=''}={}){
  const code=aborted?'parser-cancelled':timedOut?'parser-timeout':outputExceeded?'parser-output-limit':signal?'parser-terminated':/LocalEntryNotFoundError|not found in the cached files|Cannot find.*disk cache/i.test(stderr)?'parser-model-cache-missing':'parser-failed';
  const messages={'parser-cancelled':'解析已终止，原文及已完成结果保留。','parser-timeout':'解析超过 15 分钟上限，已停止本次进程；原文及已完成结果保留，可重试。','parser-output-limit':'解析日志超过输出上限，已停止本次进程。','parser-terminated':`解析进程被系统信号 ${signal} 终止；不能仅凭此判断为依赖错误。`,'parser-model-cache-missing':'本地解析模型缓存不可用，请检查模型文件。','parser-failed':`解析未完成（退出码 ${exitCode??'未提供'}），请查看失败信息或重试。`};
  return Object.assign(new Error(messages[code]),{code,detail:stderr.slice(-2000)});
}
