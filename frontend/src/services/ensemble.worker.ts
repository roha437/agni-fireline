import {ensemble} from '../simulation/ensemble';
self.onmessage=({data:{snapshot,settings,before}})=>{
  try{
    const prior=before?ensemble(before,settings,n=>self.postMessage({progress:n})):undefined;
    const result=ensemble(snapshot,settings,n=>self.postMessage({progress:n+(before?settings.size:0)}));
    self.postMessage({result,prior});
  }catch(e){self.postMessage({error:String(e)})}
};
