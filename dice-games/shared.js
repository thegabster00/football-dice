// Shared by the home screen and every game: one sound switch, one list of player names, and one backup.
// Each sport still keeps its own records under its own names (fd. football, bd. basketball, bsb. baseball).
{
const get=k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}},set=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
const PRE={football:'fd',basketball:'bd',baseball:'bsb'};
// First run: carry over the sound switch and your name from the separate apps, if this browser has them.
if(get('dice.mute')==null)set('dice.mute',Object.values(PRE).some(p=>get(p+'.mute')));
if(get('dice.me')==null){const me=get('bd.me')||get('bsb.me');if(me)set('dice.me',me)}
const hist=s=>{const h=get(PRE[s]+'.history');return Array.isArray(h)?h.filter(g=>g&&Array.isArray(g.names)&&Array.isArray(g.score)):[]};
const key=n=>String(n).trim().toLowerCase().replace(/\s+/g,' ');
window.DICE={get,set,PRE,hist,key,
  // Everyone who has played any sport here, each in the way it was last typed.
  names(){const m={};for(const g of Object.keys(PRE).flatMap(hist).sort((a,b)=>a.at-b.at))g.names.forEach((n,t)=>{if(!g.cpu||g.cpu.t!==t)m[key(n)]=String(n)});return Object.values(m)}};
}
