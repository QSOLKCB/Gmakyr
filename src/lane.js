// SPDX-License-Identifier: Apache-2.0
// One running task per lane. Keep only the newest waiting input per key.
// Cancelled callers resolve to undefined. Validation errors reject normally.
export class Lane {
  constructor(name,report=()=>{},create=()=>new Worker(new URL('./worker.js',import.meta.url),{type:'module',name})){
    this.create=create;
    this.report=report;
    this.waiting=new Map();
    this.serial=0;
    this.local=false;
  }
  run(kind,input,key=kind){
    return new Promise((resolve,reject)=>{
      this.waiting.get(key)?.resolve();
      this.waiting.set(key,{id:++this.serial,kind,input,key,resolve,reject});
      this.pump();
    });
  }
  pump(){
    if(this.active||!this.waiting.size)return;
    clearTimeout(this.idle);
    const job=this.active=this.waiting.values().next().value;
    this.waiting.delete(job.key);
    const {kind,input,id}=job;
    job.started=performance.now();
    if(!this.local){
      try{
        if(!this.worker){
          const w=this.worker=this.create();
          w.onmessage=({data})=>this.finish(data);
          w.onerror=w.onmessageerror=e=>{
            if(w!==this.worker)return;
            e.preventDefault();
            this.fallback();
          };
        }
        this.worker.postMessage({kind,input,id});
        this.deadline=setTimeout(()=>{
          if(this.active!==job)return;
          this.release();
          this.finish({id,error:kind+' worker timed out'});
        },60000);
        this.report(kind,'worker');
        return;
      }catch{this.fallback();}
    }else this.runLocal(job);
  }
  release(){
    clearTimeout(this.deadline);
    clearTimeout(this.idle);
    this.worker?.terminate();
    this.worker=null;
  }
  fallback(){
    this.release();
    this.local=true;
    if(this.active)this.runLocal(this.active);
  }
  async runLocal(job){
    this.report(job.kind,'local');
    try{
      const {execute}=await import('./tasks.js');
      if(this.active===job)this.finish({id:job.id,result:await execute(job.kind,job.input)});
    }catch(error){this.finish({id:job.id,error:error.message});}
  }
  finish({id,result,error}){
    const job=this.active;
    if(!job||id!==job.id)return;
    clearTimeout(this.deadline);
    this.active=null;
    this.report(job.kind,this.local?'local':'worker',performance.now()-job.started);
    if(error)job.reject(Error(error));else job.resolve(result);
    if(this.worker&&!this.waiting.size)this.idle=setTimeout(()=>this.release(),30000);
    this.pump();
  }
  cancel(key){
    this.waiting.get(key)?.resolve();
    this.waiting.delete(key);
    if(this.active?.key!==key)return;
    this.release();
    this.report(this.active.kind,this.local?'local':'worker',null);
    this.active.resolve();
    this.active=null;
    this.pump();
  }
  close(){
    for(const job of this.waiting.values())job.resolve();
    this.waiting.clear();
    this.active?.resolve();
    this.active=null;
    this.release();
  }
}
