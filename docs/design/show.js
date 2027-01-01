// Shows the mock-ups: fills in their {{values}}, loops and conditions. Only for looking at them, not for the app.
class DCLogic { constructor(){ this.props={}; } setState(p){ Object.assign(this.state,p); draw(); } }
const get=(path,sc)=>{ path=path.trim(); if(path==='true')return true; if(path==='false')return false; const v=path.split('.').reduce((a,k)=>a?.[k],sc); if(v===undefined)console.error('HOLE',path); return v; };
const fill=(t,sc)=>t.replace(/\{\{(.+?)\}\}/g,(_,p)=>get(p,sc));
function walk(n,sc,out){ for(const c of n.childNodes){ if(c.nodeType===3){out.append(fill(c.data,sc));continue} if(c.nodeType!==1)continue;
 const t=c.localName; const hole=(a)=>get(c.getAttribute(a).slice(2,-2),sc);
 if(t==='helmet')continue;
 if(t==='sc-for'){for(const it of hole('list'))walk(c,{...sc,[c.getAttribute('as')]:it},out);continue}
 if(t==='sc-if'){if(hole('value'))walk(c,sc,out);continue}
 const e=c.cloneNode(false); for(const a of [...c.attributes]){ if(a.name==='onclick'){e.removeAttribute('onclick');e.onclick=hole('onclick')} else if(a.name==='disabled'){e.disabled=hole('disabled')} else e.setAttribute(a.name,fill(a.value,sc)); }
 walk(c,sc,e); out.append(e);} }
let inst,tpl,host; function draw(){ host.replaceChildren(); walk(tpl,inst.renderVals(),host); }
addEventListener('DOMContentLoaded',()=>{ tpl=document.querySelector('x-dc'); document.head.append(...tpl.querySelector('helmet').children); tpl.remove(); host=document.createElement('div'); document.body.append(host);
 const C=(new Function('DCLogic',document.querySelector('[data-dc-script]').textContent+';return Component'))(DCLogic); inst=new C(); window.inst=inst; draw(); });
