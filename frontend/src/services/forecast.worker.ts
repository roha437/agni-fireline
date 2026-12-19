import {forecast,latestOnly} from './propagation';

const next=latestOnly();
let request:AbortController|undefined;
self.onmessage=async ({data:{id,url,state}})=>{
  const current=next();
  request?.abort();
  request=new AbortController();
  if(!state) return;
  try {
    const result=await forecast(url,state,request.signal);
    if(current()) self.postMessage({id,result});
  } catch(err) {
    if(current()) self.postMessage({id,error:String(err)});
  }
};
