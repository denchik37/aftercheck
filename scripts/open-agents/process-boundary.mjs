// Bounded lifecycle for disposable qualification subprocesses. No financial
// operation is retried or described as rolled back when its process is stopped.
export function boundProcess(child,{timeout,timeoutCode,startCode}) {
  let failure=null,settled=false,killTimer,drainTimer,resolveCompletion;
  const completion=new Promise(resolve=>{resolveCompletion=resolve;});
  const killGroup=signal=>{
    if(!child.pid)return;
    try {process.kill(-child.pid,signal);} catch {child.kill(signal);}
  };
  const finish=(code,signal)=>{
    if(settled)return;settled=true;
    clearTimeout(timer);clearTimeout(killTimer);clearTimeout(drainTimer);
    // The leader may exit before a descendant finishes. Escalate the owned
    // group on failure even when Node has already reported leader exit.
    if(failure||signal||code!==0)killGroup('SIGKILL');
    resolveCompletion({code,signal,failure});
  };
  const stop=code=>{
    if(settled)return completion;
    failure??=code;
    if(!killTimer){
      killGroup('SIGTERM');
      killTimer=setTimeout(()=>{
        killGroup('SIGKILL');
        drainTimer=setTimeout(()=>{
          if(settled)return;
          child.stdin.destroy();child.stdout.destroy();child.stderr.destroy();child.unref();
          finish(child.exitCode,child.signalCode);
        },250);
      },250);
    }
    return completion;
  };
  const timer=setTimeout(()=>stop(timeoutCode),timeout);
  child.once('error',()=>stop(startCode));
  child.once('close',finish);
  return {completion,stop,get failed(){return failure!==null;}};
}
