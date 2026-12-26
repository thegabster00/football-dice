/* ===================== Football Dice ONLINE =====================
   This is added to a copy of the local app (see online/build.py), so the rules engine is the same code.
   The app rolls the dice: each die is rolled on its own with the device's secure random generator.
   A turn is one side's possession; when it ends, the other player is notified. */
window.__fdOnline=true; // the online app plays its own sounds, after the dice land
const SB='https://iejxsouhjhxeborouddx.supabase.co',KEY='sb_publishable_9juzv7eyA-RY3662dMhAhg_dF5c_J5g',FN='dynamic-action';
let ses=ls.get('fdo.ses'),players=[],list=[],leagues=[],G=null,view='lobby',gtab='game',busy=false,rolling=null,poll=null,draftC={};
const MY=()=>ses&&ses.uid, pl=id=>players.find(p=>p.id===id), pn=id=>(pl(id)||{}).display||'Player';
const mySide=()=>G?(G.p0===MY()?0:1):-1, sideId=t=>t===0?G.p0:G.p1;
document.querySelector('h1').textContent='Football Dice Online';

/* ---------- dice: one independent roll per die ---------- */
function d6(){const a=new Uint8Array(1);do crypto.getRandomValues(a);while(a[0]>=252);return a[0]%6+1}

/* ---------- server ---------- */
const email=u=>`${u}@players.football-dice.app`;
async function authCall(path,body){const r=await fetch(`${SB}/auth/v1/${path}`,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.msg||d.error_description||d.message||'Sign-in failed');return d}
function keep(d){ses={at:d.access_token,rt:d.refresh_token,exp:Date.now()+(d.expires_in-60)*1000,uid:d.user.id};ls.set('fdo.ses',ses)}
async function tok(){if(!ses)throw new Error('Please sign in');
  if(Date.now()>ses.exp){try{keep(await authCall('token?grant_type=refresh_token',{refresh_token:ses.rt}))}catch(e){ses=null;ls.set('fdo.ses',null);view='login';throw e}}
  return ses.at}
async function api(path,o={}){const t=await tok();
  const r=await fetch(`${SB}/rest/v1/${path}`,{...o,headers:{apikey:KEY,Authorization:'Bearer '+t,'Content-Type':'application/json',Prefer:'return=representation',...(o.headers||{})}});
  const x=await r.text();let d=null;try{d=x?JSON.parse(x):null}catch(e){}
  if(!r.ok)throw new Error((d&&(d.message||d.hint))||('Server error '+r.status));return d}
// The same, retried up to 3 times if the connection drops or the server hiccups (not for real refusals).
async function apiR(path,o={}){let last;for(let i=0;i<3;i++){try{return await api(path,o)}catch(e){last=e;if(!/Failed to fetch|NetworkError|Load failed|network|Server error 5|Server error 429/i.test(e.message))throw e;await sleep(300*(i+1)**2)}}throw last}
async function notify(game_id,kind){return pushTo({game_id,kind})}
// Push notifications reach phones where the app is closed or in the background.
async function pushTo(body){try{await fetch(`${SB}/functions/v1/${FN}`,{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+await tok(),'Content-Type':'application/json'},body:JSON.stringify(body)})}catch(e){}}

/* ---------- local app hooks: online games never touch the local game or records ---------- */
save=()=>{};syncHist=function(){};

/* ---------- turns ---------- */
// Whose move it is in the rules: the receiving side on a return, otherwise the side with the ball (kicker on kicks).
function base(){const ph=S.phase;if(ph==='over')return -1;if(ph==='kret'||ph==='pret')return 1-S.off;return S.off}
const actorSide=()=>S.phase==='over'?-1:S.handoff!=null?S.handoff:base();
// The same game content? (The server can store fields in a different order, so compare with sorted keys.)
const canon=v=>v&&typeof v==='object'?Array.isArray(v)?v.map(canon):Object.keys(v).sort().reduce((o,k)=>(o[k]=canon(v[k]),o),{}):v;
const same=(a,b)=>JSON.stringify(canon(a))===JSON.stringify(canon(b));
// Save my move. If the save was beaten only by a game-plan change from the other phone, send the move again on top of it.
async function push(kind){
  const over=S.phase==='over',a=actorSide(),base=G.state;
  for(let i=0;i<4;i++){const body={state:S,turn:over?null:sideId(a),status:over?'over':'active',version:G.version+1};
    const r=await apiR(`games?id=eq.${G.id}&version=eq.${G.version}`,{method:'PATCH',body:JSON.stringify(body)});
    if(r&&r.length){G=r[0];if(kind)notify(G.id,kind);nudge([G.p0,G.p1],{what:'game',game:G.id});return true}
    const now=(await apiR(`games?id=eq.${G.id}&select=*`))[0];
    if(!now||now.status!=='active'||!same(now.state,base))break; // a real change: the move can't stand
    G.version=now.version;G.plans=now.plans}
  toast('The game changed on the other phone. Reloading.');await openGame(G.id);return false}
// Run one of my moves: the rules engine does the work, the defense's game plan answers for it, then save.
// The start of my turn, for the possession summary in the other player's notification.
function markTurn(){if(!S.turnStart||S.turnStart.who!==MY())S.turnStart={who:MY(),log:S.log.length,st:JSON.parse(JSON.stringify(S.st)),score:S.score.slice()}}
const fgDist=t=>{const m=/Field goal from (own|opp) (\d+)/.exec(t);return m?(m[1]==='opp'?+m[2]:100-m[2])+17:0};
// One line on what my possession did: "79-yd TD drive, extra point good", "45-yd punt after a 12-yd drive", "34-yd field goal"...
function summarize(){const me=mySide(),t=S.turnStart;if(!t||me<0)return '';const a=S.st[me],o=t.st[me],b=S.st[1-me],ob=t.st[1-me],L=S.log.slice(t.log).map(e=>e.t),has=re=>L.some(x=>re.test(x)),last=re=>L.slice().reverse().find(x=>re.test(x))||'';
  const yds=a.yds-o.yds,dy=yds>0?`${yds}-yd drive`:yds<0?`${-yds}-yd loss`:'',p=[];const d=k=>(a[k]||0)-(o[k]||0),db=k=>(b[k]||0)-(ob[k]||0);
  if(has(/onside kick: RECOVERED/))p.push('recovered an onside kick');
  if(d('td')>0){const tdl=last(/TOUCHDOWN/);const r=/(kick|punt|free kick) return: (?:TOUCHDOWN from|(\d+) yds)/.exec(tdl);
    p.push(/return/.test(tdl)?`${/punt/.test(tdl)?'punt':'kick'} return touchdown`:/Hail Mary/.test(tdl)?'Hail Mary touchdown':`${Math.max(yds,1)}-yd TD drive`);
    if(d('xpm'))p.push('extra point good');else if(d('xpa'))p.push('extra point missed');else if(d('tpm'))p.push('two-point try good');else if(d('tpa'))p.push('two-point try failed')}
  if(d('fgm')>0)p.push(`${fgDist(last(/Field goal from .*GOOD/))}-yd field goal${yds>0?` after a ${dy}`:''}`);
  else if(d('fga')>0)p.push(`missed ${fgDist(last(/Field goal from .*MISSED/))}-yd field goal`);
  if(d('pu')>0)p.push(has(/BLOCKED/)?'punt blocked':`${d('puy')}-yd punt${yds>0?` after a ${dy}`:''}`);
  if(db('td')>0&&has(/PICK 6|picked off/))p.push('threw a Pick 6');
  else if(d('tov')>0)p.push(has(/FUMBLE|fumble on the return/)?'fumble lost':has(/INTERCEPTED/)?'Hail Mary intercepted':has(/fake punt stopped/)?'fake punt stopped':'turnover'+(yds>0?` after a ${dy}`:''));
  if(d('dn')>0)p.push(`turnover on downs${yds>0?` after a ${dy}`:''}`);
  if(db('sf')>0)p.push('gave up a safety');
  if(has(/kneel it out/))p.push('kneeled it out');
  if(!p.length&&dy)p.push(dy);
  const sc=`${S.names[0]} ${S.score[0]}–${S.score[1]} ${S.names[1]}`;
  return p.length?`${S.names[me]}: ${p.join(', ')} (${sc})`:`${sc}`}
// While a move is applied and saved the screen isn't redrawn (no flash of the result); the dice are then revealed die by die.
let holdRender=false;
async function move(fn){if(busy||!myTurn())return;busy=true;gtab='game';animQ=[];if(S)markTurn();const before=JSON.parse(JSON.stringify(S));holdRender=true;
  try{const me=mySide();await fn();autoDefense();
    if(S.phase!=='over'&&base()!==me&&S.handoff==null)S.handoff=me; // my possession is over: confirm before passing
    if(S.phase!=='over'&&base()===me)S.handoff=null;
    if(S.phase==='over')S.note=summarize();
    const saved=await push(S.phase==='over'?'final':null);holdRender=false;
    if(saved){await playAnims(before);playFor(S.log.slice(before.log.length))}else animQ=[];if(S.phase==='over'&&G.league_id)leagueAdvance(G.league_id).catch(()=>{})}
  catch(e){toast(e.message)}finally{holdRender=false;busy=false;rolling=null;render()}}
const myTurn=()=>G&&G.status==='active'&&G.turn===MY();

/* ---------- the defensive game plan ---------- */
const DEF_PLAN={blitz:{on:[],type:'dice'},aud:{on:[],row:'worst'},hold:'reroll',chal:'never'};
const planOf=t=>Object.assign({},DEF_PLAN,(G.plans||{})[sideId(t)]||{});
const CONDS=[['d1','1st down'],['d2','2nd down'],['d3','3rd down'],['d4','4th down'],['rz','Red zone'],['gl','Goal to go']];
const hit=on=>on.some(c=>c==='d'+S.down||(c==='rz'&&S.pos>=80)||(c==='gl'&&S.tgt>=100));
function score(v){const s=sq(v);if(s.u)return 0;return (s.td?1000:0)+(s.fd?100:0)+s.y-(s.lose||0)*500}
function worstRow(){let best=1,bv=1e9;for(let i=0;i<6;i++){const v=Math.max(...[ONE,TWO].map(cs=>{const o=odds([i],cs);return o.fd-o.lose}));if(v<bv){bv=v;best=i+1}}return best}
function bestSquare(row){let b=null,bv=-1e9;for(let r=0;r<6;r++){if(row&&r!==row-1)continue;for(let c=0;c<12;c++){const v=score(C.p[r][c]);if(v>bv){bv=v;b=[r,c]}}}return b}
// Decided once per snap, before the offense rolls, and shown to the offense.
function dcall(){if(S.phase!=='play'||S.hold)return null;
  // Same snap = same situation; a play, penalty or timeout makes a new one. (Not the log length: the call itself adds log lines.)
  const key=[S.off,S.down,S.pos,S.tgt,S.poss.join(),S.st[0].pl,S.st[1].pl,S.to.join(),S.score.join()].join('|');
  if(S.dcall&&S.dcall.key===key)return S.dcall;
  const d=1-S.off,P=planOf(d),c={key,blitz:null,cross:null,aud:null};
  if(P.aud.on.length&&hit(P.aud.on)&&S.aud[d]>0){c.aud=P.aud.row==='worst'?worstRow():+P.aud.row;S.aud[d]--;S.st[d].au++;log(`${S.names[d]} defensive audible: offense must use row ${c.aud}`,d)}
  if(P.blitz.on.length&&hit(P.blitz.on)&&S.blz[d]>0){c.blitz=P.blitz.type;S.blz[d]--;S.st[d].bz++;
    if(c.blitz==='cross'){c.cross=bestSquare(c.aud);log(`${S.names[d]} blitz: cross out White ${c.cross[0]+1} · Green ${c.cross[1]+1} (${LB(C.p[c.cross[0]][c.cross[1]])||words(C.p[c.cross[0]][c.cross[1]])})`,d)}
    else log(`${S.names[d]} blitz: ${S.pos>=95?'must roll both green dice':'one green die only'}`,d)}
  return S.dcall=c}
// Defensive decisions that come up during a possession, answered from the plan (no waiting).
function autoDefense(){
  for(let i=0;i<20;i++){const ph=S.phase,d=1-S.off;
    if(ph==='holdq'){planOf(d).hold==='accept'?A.holdOk():A.holdRe();continue}
    if(ph==='holdrr'){const pen=-Math.min(10,Math.floor(S.pos/2));score(S.hold.v)>pen*1?A.holdOk():A.holdNew();continue}
    if(ph==='fum'){const holder=S.fctx==='ret'?1-S.off:S.off;let a,b;do{a=d6();b=d6()}while(a===b);
      log(`Fumble dice-off: ${S.names[holder]} ${a}, ${S.names[1-holder]} ${b}`,holder);a>b?A.fumO():A.fumD();continue}
    if(ph==='otstart'){let a,b;do{a=d6();b=d6()}while(a===b);log(`Overtime dice-off: ${S.names[0]} ${a}, ${S.names[1]} ${b}`,null);A.ot(a>b?0:1);continue}
    break}}
// After an offensive touchdown, a defense whose plan says so throws the flag (needs a flag and a timeout).
function autoChallenge(roller,tds){const d=1-roller;
  if(S.phase==='pat'&&S.off===roller&&S.st[roller].td>tds&&S.rr&&planOf(d).chal==='td'&&S.flag&&S.flag[d]>0&&S.to[d]>0){
    log(`${S.names[d]} challenge the touchdown (game plan)`,d);S.chPrev=S.phase;A.chalRoll(d6())}} // chPrev: a failed challenge returns to the extra point

/* ---------- rolling ---------- */
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// The roll: dice tumble for about a second, land with a bounce, and the result is kept (S.lastDice) so both players see it.
// A roll is applied and SAVED first; the animation plays after the save (so closing the app can't undo a roll).
let animQ=[];
async function show(dice,label){S.lastDice={dice:dice.map(x=>({k:x.k,v:x.v})),label,who:S.names[mySide()],t:Date.now()};seenDice=S.lastDice.t;
  animQ.push({dice:dice.map(x=>({...x})),label})}
async function playAnims(before){const q=animQ;animQ=[];if(window.__fdFast)return;for(const a of q)await reveal(a.dice,a.label,before)}
// The dice tray: the roll is already saved; the player taps each die in order (white first) to roll it.
// The screen keeps showing the game as it was before the roll until every die has landed.
function reveal(dice,label,before){return new Promise(res=>{rolling={dice:dice.map(x=>({k:x.k,v:x.v,s:'idle',f:1})),label,prev:before,next:0,done:res};render()})}
async function tapDie(i){const r=rolling;if(!r||i!==r.next||r.dice[i].s!=='idle')return;const d=r.dice[i];d.s='tumble';r.next++;
  // redraw only this die (and wake the next one), so taps on the other dice are never swallowed
  paintSlot(i);paintSlot(i+1);paintLabel();
  snd('dice');for(let k=0;k<8;k++){d.f=d6();paintSlot(i);await sleep(85)}d.s='land';d.f=d.v;paintSlot(i);
  if(r.dice.every(x=>x.s==='land')){r.all=true;paintLabel();await sleep(1000);const fin=r.done;rolling=null;fin()}}
function slotHTML(i){const r=rolling,d=r&&r.dice[i];if(!d)return '';
  return d.s==='idle'?`<button class="rd ${d.k} blank${i===r.next?' nextd':''}" data-n="rdie" data-v="${i}" aria-label="Roll the ${dieName(d.k)} die" ${i===r.next?'':'disabled'}><span>?</span></button>`
    :dieFace(d.f,d.k).replace('class="rd ',`class="rd ${d.s==='tumble'?'tumbling':'landed'} `)}
function paintSlot(i){const el=document.getElementById('ds'+i);if(el)el.innerHTML=slotHTML(i)}
function paintLabel(){const r=rolling,el=document.getElementById('rlab');if(!r||!el)return;const nx=r.dice[r.next];el.textContent=r.all?r.label:nx?`Tap the ${dieName(nx.k)} die`:'…'}
document.addEventListener('click',e=>{const b=e.target.closest('[data-n=rdie]');if(b)tapDie(+b.dataset.v)},true);
async function animate(dice,label){
  rolling={dice:dice.map(x=>({...x,v:d6()})),label,phase:'tumble'};render();
  for(let i=0;i<11;i++){await sleep(90);rolling.dice.forEach(x=>x.v=d6());paintRoll()}
  rolling.dice=dice;rolling.phase='land';paintRoll();await sleep(1300);rolling=null}
let seenDice=0;
function paintRoll(){const el=document.getElementById('rollbox');if(el)el.innerHTML=rollHTML()}
const dieName=k=>k==='w'?'white':'green';
function rollHTML(){const r=rolling;if(!r)return '';const nx=r.dice[r.next];
  return `<p class="big rl" id="rlab">${r.all?esc(r.label):`Tap the ${dieName(nx.k)} die`}</p><div class="rdice tray">${r.dice.map((d,i)=>`<span class="slot" id="ds${i}">${slotHTML(i)}</span>`).join('')}</div>
    <p class="mut">Your roll is already saved. Tap each die in order.</p>`}
const dieFace=(n,k)=>`<span class="rd ${k}" aria-label="${k==='w'?'White':'Green'} die ${n}"><svg viewBox="0 0 100 100">${PIPS[n].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="9" fill="${k==='w'?'#151515':'#f4f4ef'}"/>`).join('')}</svg></span>`;
const rollHTMLold=()=>rolling?`<div class="rdice ${rolling.phase}">${rolling.dice.map((x,i)=>dieFace(x.v,x.k).replace('class="rd ',`style="--i:${i}" class="rd `)).join('')}</div><p class="big rl">${rolling.phase==='land'?esc(rolling.label):'Rolling…'}</p>`:'';
// A roll button drawn as the dice it rolls (w = white, g = green).
const miniDie=(k,n)=>`<span class="md ${k}"><svg viewBox="0 0 100 100">${PIPS[n].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="10" fill="${k==='w'?'#151515':'#f4f4ef'}"/>`).join('')}</svg></span>`;
const dbtn=(o,v,kinds,title,sub,dis)=>`<button class="dbtn" data-o="${o}" data-v="${v}" ${dis?'disabled':''}><span class="dset">${kinds.split('').map((k,i)=>miniDie(k,[5,3,6][i]||4)).join('')}</span><b>${title}</b>${sub?`<small>${sub}</small>`:''}</button>`;
// The last roll, kept on screen for both players until the next one.
function lastRollV(){const d=S.lastDice;if(!d||rolling)return '';const fresh=d.t>seenDice;seenDice=Math.max(seenDice,d.t);
  const res=S.log.length?S.log[S.log.length-1].t:'';
  // "3rd & 5 at own 40: +6, first down" -> outcome "+6, first down" in its own box, the situation in small print
  const i=res.indexOf(': '),sit0=i>0&&/^(\d|[1-4](st|nd|rd|th)) /.test(res)?res.slice(0,i):'',out=sit0?res.slice(i+2):res;
  return `<div class="lastroll"><div class="lr-top"><div class="rdice${fresh?' land':''}">${d.dice.map((x,i)=>dieFace(x.v,x.k).replace('class="rd ',`style="--i:${i}" class="rd `)).join('')}</div><span><small>Last roll${d.who?' · '+esc(d.who):''}</small><b>${esc(d.label)}</b></span></div>
    ${out?`<div class="lr-out"><b>${esc(out)}</b>${sit0?`<small>${esc(sit0)}</small>`:''}</div>`:''}</div>`}
// A play from scrimmage or a return: white die picks the row (unless an audible set it), green dice the column.
async function playRoll(n,row){const ret=S.phase==='kret'||S.phase==='pret',dc=ret?null:dcall(),w=row||(dc&&dc.aud)||d6(),gs=[];
  for(let i=0;i<n;i++)gs.push(d6());const col=n?gs.reduce((a,b)=>a+b,0):1;
  const dice=[...(row||(dc&&dc.aud)?[]:[{k:'w',v:w}]),...gs.map(v=>({k:'g',v}))];
  await show(dice.length?dice:[{k:'w',v:w}],`${row||(dc&&dc.aud)?'Row':'White'} ${w} · ${n?'Green '+col:'column 1'}`);
  const r=w-1,c=col-1,roller=S.off,tds=S.st[S.off].td;S.lastRoll={r,c};
  const crossed=dc&&dc.cross&&dc.cross[0]===r&&dc.cross[1]===c,keepV=C.p[r][c];
  if(crossed){C.p[r][c]='NG|Crossed out';log(`Crossed-out square rolled: no gain`,1-S.off)}
  try{A.cell(r,c)}finally{if(crossed)C.p[r][c]=keepV}
  if(!ret)autoChallenge(roller,tds)}
async function kickRoll(kind,n){let s;
  for(;;){const gs=[];for(let i=0;i<n;i++)gs.push(d6());s=gs.reduce((a,b)=>a+b,0);
    await show(gs.map(v=>({k:'g',v})),`${kind==='punt'?'Punt':kind==='free'?'Free kick':'Kickoff'}: ${s}`);
    if(kind!=='punt'&&s===12){toast('Rolled 12: off the tee, kicking again');continue}break}
  A[kind](s-1)}
async function dieRoll(label){const n=d6();await show([{k:'w',v:n}],`${label}: ${n}`);return n}

/* ---------- actions (my turn) ---------- */
const O={
  play(n){move(()=>playRoll(+n))},
  aud(){gtab='aud';render()},
  audRow(row){gtab='game';move(async()=>{const o=S.off,d=1-o,dc=dcall();A.aud(o);let use=+row;
    if(dc&&dc.aud){let a,b;do{a=d6();b=d6()}while(a===b);log(`Audible dice-off: ${S.names[o]} ${a}, ${S.names[d]} ${b}`,o);
      if(a>b){S.aud[d]++;S.st[d].au--;dc.aud=null}else{S.aud[o]++;S.st[o].au--;use=dc.aud}}
    S.audRow=use;render()})},
  audGo(n){const row=S.audRow;move(async()=>{S.audRow=null;await playRoll(+n,row)})},
  punt(){move(async()=>{A.go('punt')})},puntRoll(n){move(()=>kickRoll('punt',+n))},
  fg(){move(async()=>{A.go('fg');const n=await dieRoll('Field goal');A.fg(n)})},
  pat(k){move(async()=>{const n=await dieRoll(k==='xp'?'Extra point':'Two-point try');A[k](n)})},
  kick(n){move(()=>kickRoll(S.phase==='free'?'free':'kick',+n))},
  onside(){move(async()=>{const w=d6();await show([{k:'w',v:w}],`Onside: white ${w} (need 1–3)`);if(w>3){A.onNo();return}
    const a=d6();await show([{k:'g',v:a}],`Onside: green ${a} (need 5–6)`);if(a<5){A.onNo();return}
    const b=d6();await show([{k:'g',v:b}],`Onside: green ${b} (need 5–6)`);b>=5?A.onOk():A.onNo()})},
  concede(){move(async()=>A.concede())},
  fair(){move(async()=>A.fair())},take(){move(async()=>A.take())},ret(n){move(()=>playRoll(+n))},
  trick(k){move(async()=>{const roller=S.off,tds=S.st[roller].td;A.go('trick');
    if(k==='hm'){const a=d6(),b=d6();await show([{k:'g',v:a},{k:'g',v:b}],`Hail Mary: ${a+b}`);A.trick('hm',a+b)}
    else{const n=await dieRoll(k==='qb'?'QB sneak':'Fake punt');A.trick(k,n)}autoChallenge(roller,tds)})},
  useTO(){move(async()=>A.useTO())},eatTO(){move(async()=>A.eatTO())},
  reroll(){move(async()=>{A.reroll();S.handoff=null})},
  kneel(){move(async()=>A.kneel())},
  hint(){move(async()=>A.hint())},
  cancel(){move(async()=>{A.go('play')})},
  async handoff(){if(busy)return;busy=true;try{S.note=summarize();S.turnStart=null;S.handoff=null;S.seen=S.seen||{};S.seen[MY()]=S.log.length;await push('turn')}catch(e){toast(e.message)}finally{busy=false;render()}},
  // ----- navigation, account, lobby -----
  tab(t){gtab=t;render()},
  lobby(){view='lobby';G=null;S=null;loadLobby()},
  local(){location.href='./?local=1'},
  async open(id){await openGame(id)},
  async refresh(){G?await openGame(G.id):await loadLobby()},
  async new(){view='new';draftC={};try{players=await api('profiles?select=id,username,display&order=display')}catch(e){}render()},
  plan(){view='plan';render()},
  async signout(){ses=null;ls.set('fdo.ses',null);view='login';render()},
  async push(){await enablePush()},
};

/* ---------- account ---------- */
async function signIn(up){const u=document.getElementById('lu').value.trim(),p=document.getElementById('lp').value,lo=u.toLowerCase();
  const msg=document.getElementById('lmsg');msg.textContent='';
  if(!/^[a-z0-9_]{3,16}$/.test(lo)){msg.textContent='Usernames are 3–16 letters, numbers or _.';return}
  if(p.length<6){msg.textContent='Passwords need at least 6 characters.';return}
  try{keep(up?await authCall('signup',{email:email(lo),password:p,data:{username:lo,display:u}}):await authCall('token?grant_type=password',{email:email(lo),password:p}));view='lobby';loadLobby()}
  catch(e){msg.textContent=/already/i.test(e.message)?'That username is taken.':/invalid/i.test(e.message)?'Wrong username or password.':e.message}}

/* ---------- push notifications ---------- */
const pushOK=()=>'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
async function enablePush(){
  if(!pushOK()){toast(/iPhone|iPad/.test(navigator.userAgent)?'Add the app to your Home Screen first, then open it from there':'This browser can’t do notifications');return}
  try{const perm=await Notification.requestPermission();if(perm!=='granted'){toast('Notifications are off. Turn them on in Settings.');return}
    const reg=await navigator.serviceWorker.ready;
    const {publicKey}=await (await fetch(`${SB}/functions/v1/${FN}`,{headers:{apikey:KEY}})).json();
    const k=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')+'==='.slice((publicKey.length+3)%4)),c=>c.charCodeAt(0));
    const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:k});
    const j=sub.toJSON();await api('push_subs?on_conflict=endpoint',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({endpoint:j.endpoint,sub:j})});
    ls.set('fdo.push',1);toast('Notifications on for this device');render()}
  catch(e){toast('Could not turn on notifications: '+e.message)}}

/* ---------- loading ---------- */
async function loadLobby(){view='lobby';G=null;S=null;clearInterval(poll);const navStamp=++navSeq;
  try{let all;[players,all,leagues]=await Promise.all([api('profiles?select=id,username,display&order=display'),api('games?select=*&order=updated_at.desc&limit=300'),api('leagues?select=*&order=created_at.desc').catch(()=>[])]);
    // League members can see each other's games; the lobby lists only yours.
    list=all.filter(g=>g.p0===MY()||g.p1===MY())}catch(e){if(!ses){render();return}toast(e.message)}
  if(navStamp!==navSeq)return; // they went somewhere else meanwhile
  render()}
let navSeq=0;
async function openGame(id){if((busy||rolling)&&G&&G.id===id)return; // never reload a game in the middle of my own roll
  clearInterval(poll);const navStamp=++navSeq;
  try{if(!players.length)players=await api('profiles?select=id,username,display');const r=await api(`games?id=eq.${id}&select=*`);if(!r.length){toast('Game not found');return loadLobby()}
    if(navStamp!==navSeq)return;
    if(G&&G.id===r[0].id&&G.version>r[0].version){view='game';render();return} // what I have is newer
    G=r[0];view='game';S=G.state;if(S&&S.chart)C=S.chart;gtab=gtab==='box'||gtab==='log'?gtab:'game';
    if(!S&&G.status==='active'&&(G.p0===MY()||G.p1===MY()))await kickoffLeagueGame();
    if(G.p0!==MY()&&G.p1!==MY())gtab='box'}
  catch(e){toast(e.message)}
  render();
  // Backup for the live connection: while waiting on the other player, ask every 3 seconds whether the game changed
  // (a tiny request), and load it only when it has.
  poll=setInterval(async()=>{if(view!=='game'||!G||myTurn()||busy||rolling||document.hidden)return;const id=G.id,v=G.version;
    try{const q=await api(`games?id=eq.${id}&select=version`);if(!q[0]||q[0].version<=v)return;
      const r=await api(`games?id=eq.${id}&select=*`);if(r[0]&&G&&r[0].id===G.id&&r[0].version>G.version&&!busy&&!rolling){const was=myTurn(),old=S&&S.log?S.log.length:0;G=r[0];S=G.state;if(S&&S.chart)C=S.chart;render();if(S&&S.log&&S.log.length>old)playFor(S.log.slice(old));if(!was&&myTurn()){toast('Your ball!');snd('turn',1,1)}}}catch(e){}},3000)}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&ses){G?openGame(G.id):view==='lobby'&&loadLobby()}});

/* ---------- challenges ---------- */
const PRESET=[['P6|Pick 6','Pick 6'],['HDG','Half the distance to the goal (HDG)'],['1ST','First down'],['TD','Touchdown'],['TO','TO'],['NG','No gain'],['20','20 yards'],['-5|Sack','Sack −5']];
const CU_DEF=['P6|Pick 6','HDG','1ST'];
// Answering and sending challenges: one tap only (the button says what it's doing), always against the latest copy.
let acting=false;
function working(sel,text){document.querySelectorAll(sel).forEach(b=>{b.disabled=true;if(text&&b.matches('[data-o]'))b.dataset.was=b.textContent});const b=document.querySelector(sel);if(b&&text)b.textContent=text}
async function sendChallenge(){if(acting)return;const v=id=>document.getElementById(id).value;const opp=v('cop');if(!opp){toast('Pick an opponent');return}acting=true;working('[data-o=send]','Sending…');
  try{return await sendChallenge0(opp,v)}finally{acting=false}}
async function sendChallenge0(opp,v){
  const home=v('chome')==='me',cust=[0,1,2].map(i=>v('cc'+i)),nfl={};nfl[MY()]=v('cteam');
  const row={p0:home?opp:MY(),p1:home?MY():opp,settings:{N:v('cmode')==='game'?(+v('cn')>=5?+v('cn'):5):5,mode:v('cmode'),drives:+v('cn')<5?+v('cn'):1,cust,wx:v('cwx'),nfl,toss:v('ctoss')}};
  try{const r=await apiR('games',{method:'POST',body:JSON.stringify(row)});notify(r[0].id,'challenge');nudge([opp],{what:'lobby'});toast('Challenge sent');await loadLobby()}catch(e){toast('Couldn’t send the challenge: '+e.message);render()}}
function tossSheet(id){const g=list.find(x=>x.id===id);if(!g)return;const me=MY(),ch=g.created_by,cp=(g.settings||{}).toss||'receive';
  ovl.innerHTML=`<div class="ov" id="tossov"><div class="mod sheet"><div class="coin" id="coin"><i class="h">H</i><i class="t">T</i></div>
    <h3>Coin toss</h3><p class="mut">${esc(pn(ch))} chose to <b>${cp==='receive'?'receive':'kick off'}</b> if they win. Call it, and pick yours if you win.</p>
    <div class="seg two-way" id="tpref"><button data-n="tp" data-v="receive" aria-current="true">I'd receive</button><button data-n="tp" data-v="kick" aria-current="false">I'd kick off</button></div>
    <div class="dgrid"><button class="pri" data-n="call" data-v="heads" data-g="${id}">Heads</button><button class="pri" data-n="call" data-v="tails" data-g="${id}">Tails</button></div>
    <button class="ghost" data-n="tossx">Back</button></div></div>`}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-n=tp],[data-n=call],[data-n=tossx]');if(!b)return;
  if(b.dataset.n==='tossx'){ovl.innerHTML='';return}
  if(b.dataset.n==='tp'){document.querySelectorAll('#tpref button').forEach(x=>x.setAttribute('aria-current',x===b));return}
  if(acting)return;const id=b.dataset.g,call=b.dataset.v,mine=(document.querySelector('#tpref [aria-current=true]')||{}).dataset?.v||'receive';
  const g=list.find(x=>x.id===id);if(!g)return;const me=g.p0===MY()?0:1,flip=coin()?'heads':'tails';
  document.querySelectorAll('#tossov button').forEach(x=>x.disabled=true);
  const c=document.getElementById('coin');if(c&&!window.__fdFast){snd('coin');c.classList.add('spin',flip);await sleep(1700);snd('clack');snd('drums',1,.3)}
  const won=flip===call;const h3=document.querySelector('#tossov h3');if(h3)h3.textContent=`${flip[0].toUpperCase()+flip.slice(1)}! ${won?'You win the toss':pn(g.created_by)+' wins the toss'}`;
  if(!window.__fdFast)await sleep(1100);
  newState.toss={caller:me,call,pref:{[me]:mine,[1-me]:(g.settings||{}).toss||'receive'}};newState.flip=flip;ovl.innerHTML='';answer(id,true)},true);
async function answer(id,yes){if(acting)return;acting=true;const team=(document.getElementById('at-'+id)||{}).value||'random';
  working(`[data-o=accept][data-v="${id}"],[data-o=decline][data-v="${id}"]`);const btn=document.querySelector(`[data-o=${yes?'accept':'decline'}][data-v="${id}"]`);if(btn)btn.textContent=yes?'Accepting…':'Declining…';
  try{const g=(await apiR(`games?id=eq.${id}&select=*`))[0];
    if(!g||g.status!=='pending'){toast(!g?'That challenge is gone':g.status==='cancelled'?'They cancelled that challenge':'That challenge was already answered');if(g&&g.status==='active')return openGame(id);return loadLobby()}
    if(!yes){const r=await apiR(`games?id=eq.${id}&version=eq.${g.version}`,{method:'PATCH',body:JSON.stringify({status:'declined',version:g.version+1})});if(!r||!r.length)throw new Error('it changed, try again');notify(id,'declined');nudge([g.created_by],{what:'lobby'});toast('Challenge declined');return loadLobby()}
    const st=g.settings,nfl=Object.assign({},st.nfl);nfl[MY()]=team;
    for(const p of [g.p0,g.p1])if(nfl[p]==='random'||nfl[p]===undefined){const used=Object.values(nfl);const opts=TEAMS.map(t=>t[0]).filter(a=>!used.includes(a));nfl[p]=opts[Math.floor(Math.random()*opts.length)]}
    S=newState(g,nfl);const turn=sideId0(g,S.off);
    const r=await apiR(`games?id=eq.${id}&version=eq.${g.version}`,{method:'PATCH',body:JSON.stringify({status:'active',state:S,turn,version:g.version+1})});
    if(!r||!r.length){const x=(await apiR(`games?id=eq.${id}&select=*`))[0];if(x&&x.status==='active')return openGame(id);throw new Error('it changed, try again')}
    notify(id,'accepted');nudge([g.created_by],{what:'game',game:id});
    // straight into the game, no second load
    navSeq++;G=r[0];S=G.state;C=S.chart;view='game';gtab='game';gameFrom='lobby';list=list.map(x=>x.id===id?G:x);render()}
  catch(e){toast('Couldn’t '+(yes?'accept':'decline')+': '+e.message);loadLobby()}finally{acting=false}}
const sideId0=(g,t)=>t===0?g.p0:g.p1;
// A new game from its settings: the chart with its custom squares, NFL teams, weather, and the opening dice roll.
function newState(g,nfl){const st=g.settings||{};
  const chart={p:PHOTO.map(r=>r.slice()),k:KICK.slice(),v:2};CUSTOM.forEach(([r,c],i)=>chart.p[r][c]=(st.cust||[])[i]||CU_DEF[i]);
  // Coin toss: the caller calls it; the winner's choice (receive or kick) decides who gets the ball first.
  // toss = {caller: side, call: 'heads'|'tails', pref: {0: 'receive'|'kick', 1: ...}}; with none (league games) it's tossed for both.
  const t=newState.toss||{caller:1,call:Math.random()<.5?'heads':'tails',pref:{}},flip=newState.flip||(coin()?'heads':'tails');
  const win=flip===t.call?t.caller:1-t.caller,pref=t.pref[win]||'receive',first=pref==='receive'?win:1-win;newState.toss=null;newState.flip=null;
  const s=fresh([pn(g.p0),pn(g.p1)],st.N||5,first);s.chart=chart;s.nfl=[nfl[g.p0]||'',nfl[g.p1]||''];
  s.wx=st.wx==='random'||!st.wx?wxRand():st.wx;s.seen={};
  S=s;log(`Coin toss: ${s.names[t.caller]} called ${t.call}, it's ${flip}. ${s.names[win]} wins the toss and elects to ${pref==='receive'?'receive':'kick off'} · weather: ${WX[s.wx]}`,win);
  if(st.mode&&st.mode!=='game'){log(MODES[st.mode],null);modeStart(st.mode,first,st.drives||1)}return s}
function coin(){const a=new Uint8Array(1);crypto.getRandomValues(a);return a[0]&1}
async function kickoffLeagueGame(){const nfl=Object.assign({},(G.settings||{}).nfl);
  for(const p of [G.p0,G.p1])if(!nfl[p]||nfl[p]==='random'){const used=Object.values(nfl);const o=TEAMS.map(t=>t[0]).filter(a=>!used.includes(a));nfl[p]=o[Math.floor(Math.random()*o.length)]}
  const s=newState(G,nfl);
  const r=await api(`games?id=eq.${G.id}&version=eq.${G.version}`,{method:'PATCH',body:JSON.stringify({state:s,turn:sideId0(G,s.off),version:G.version+1})});
  if(r&&r.length){G=r[0];S=G.state;C=S.chart;if(G.turn!==MY())notify(G.id,'turn');nudge([G.p0,G.p1],{what:'game',game:G.id})}else{const x=(await api(`games?id=eq.${G.id}&select=*`))[0];G=x;S=x.state;if(S)C=S.chart}}
async function cancelCh(id){if(acting)return;acting=true;working(`[data-o=cancelCh][data-v="${id}"]`,'Cancelling…');
  try{const g=(await apiR(`games?id=eq.${id}&select=*`))[0];if(g&&g.status==='pending'){const r=await apiR(`games?id=eq.${id}&version=eq.${g.version}`,{method:'PATCH',body:JSON.stringify({status:'cancelled',version:g.version+1})});if(r&&r.length){nudge([g.p0,g.p1],{what:'lobby'});toast('Challenge cancelled')}}else toast('They already answered it')}
  catch(e){toast('Couldn’t cancel: '+e.message)}finally{acting=false}loadLobby()}

/* ---------- game plan editor ---------- */
async function savePlan(){const P={blitz:{on:[...document.querySelectorAll('[name=pb]:checked')].map(x=>x.value),type:document.getElementById('pbt').value},
  aud:{on:[...document.querySelectorAll('[name=pa]:checked')].map(x=>x.value),row:document.getElementById('par').value},
  hold:document.getElementById('ph').value,chal:document.getElementById('pc').value};
  for(let i=0;i<3;i++){try{const r=(await api(`games?id=eq.${G.id}&select=*`))[0];const plans=Object.assign({},r.plans);plans[MY()]=P;
      const u=await api(`games?id=eq.${G.id}&version=eq.${r.version}`,{method:'PATCH',body:JSON.stringify({plans,version:r.version+1})});
      if(u&&u.length){G=u[0];S=G.state;nudge([G.p0,G.p1],{what:'game',game:G.id});toast('Game plan saved');view='game';render();return}}catch(e){if(i===2)toast(e.message)}}}

/* ---------- screens ---------- */
const nav=items=>document.getElementById('nav').innerHTML=items.map(([k,l,cur])=>`<button data-o="${k}" aria-current="${!!cur}">${l}</button>`).join('');
const isStandalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone;
function loginV(){return `<section class="setup"><p>Play Football Dice against friends on your phones. Pick a username and password; no email needed.</p>
  <label for="lu">Username</label><input id="lu" autocomplete="username" autocapitalize="none" maxlength="16">
  <label for="lp">Password</label><input id="lp" type="password" autocomplete="current-password">
  <p id="lmsg" class="err" role="alert"></p>
  <div class="row"><button class="pri" data-o="signin">Sign in</button><button data-o="signup">Create account</button></div>
  <p class="mut">Forgot your password? Ask Gabe to reset it.</p></section>`}
function gameRow(g){const me=MY(),opp=g.p0===me?g.p1:g.p0,s=g.state,sc=s?` · ${s.score[g.p0===me?0:1]}–${s.score[g.p0===me?1:0]}`:'';
  return `<li><button data-o="open" data-v="${g.id}"><span>${esc(pn(opp))}${sc}</span><b>${g.status==='over'?(s.score[g.p0===me?0:1]>s.score[g.p0===me?1:0]?'Won':'Lost'):!s?'Ready: tap to kick off':g.turn===me?'Your turn':'Their turn'}</b></button></li>`}
function lobbyV(){const me=MY(),act=list.filter(g=>g.status==='active'),mine=act.filter(g=>g.turn===me||!g.state),theirs=act.filter(g=>g.turn!==me&&g.state),
  inc=list.filter(g=>g.status==='pending'&&g.created_by!==me),out=list.filter(g=>g.status==='pending'&&g.created_by===me),done=list.filter(g=>g.status==='over');
  const fin=done.filter(g=>g.state).map(g=>{const t=g.p0===me?0:1;return {w:g.state.score[t]>g.state.score[1-t],opp:g.p0===me?g.p1:g.p0,pf:g.state.score[t],pa:g.state.score[1-t]}});
  const W=fin.filter(x=>x.w).length,h2h={};fin.forEach(x=>{const r=h2h[x.opp]||(h2h[x.opp]={w:0,l:0});x.w?r.w++:r.l++});
  let h=`<div class="row"><button class="pri" data-o="new">Challenge a friend</button><button class="ghost" data-o="refresh">Refresh</button>${typeof Notification!=='undefined'&&ls.get('fdo.push')&&Notification.permission==='granted'?'':`<button class="ghost" data-o="push">Turn on notifications</button>`}</div>`;
  if(!isStandalone()&&/iPhone|iPad/.test(navigator.userAgent))h+=`<div class="note">To get turn notifications on iPhone, add this app to your Home Screen (Share → Add to Home Screen) and open it from there.</div>`;
  if(inc.length)h+=`<h3>Challenges for you</h3>${inc.map(g=>`<div class="prompt"><p class="big">${esc(pn(g.created_by))} challenged you</p><p class="mut">${gameDesc(g.settings)} · you're ${g.p1===me?'home':'away'}</p>
    <label class="mut" for="at-${g.id}">Your NFL team</label><select class="sel" id="at-${g.id}"><option value="random">Random</option><option value="">None</option>${TEAMS.slice().sort((x,y)=>x[2].localeCompare(y[2])).map(t=>`<option value="${t[0]}">${t[2]}</option>`).join('')}</select>
    <div class="row"><button class="pri" data-o="accept" data-v="${g.id}">Accept and kick off</button><button class="bad" data-o="decline" data-v="${g.id}">Decline</button></div></div>`).join('')}`;
  h+=leaguesBlock();
  h+=`<h3>Your turn</h3>${mine.length?`<ul class="gl">${mine.map(gameRow).join('')}</ul>`:'<p class="mut">Nothing waiting on you.</p>'}`;
  if(theirs.length)h+=`<h3>Waiting on them</h3><ul class="gl">${theirs.map(gameRow).join('')}</ul>`;
  if(out.length)h+=`<h3>Challenges you sent</h3><ul class="gl">${out.map(g=>`<li><button data-o="cancelCh" data-v="${g.id}"><span>${esc(pn(g.p0===me?g.p1:g.p0))} · waiting for an answer</span><b>Cancel</b></button></li>`).join('')}</ul>`;
  h+=`<h3>Your record</h3><div class="kp"><div><b>${W}–${fin.length-W}</b><span>online record</span></div><div><b>${pg(fin.reduce((a,x)=>a+x.pf,0),fin.length)}</b><span>points a game</span></div><div><b>${pg(fin.reduce((a,x)=>a+x.pa,0),fin.length)}</b><span>allowed a game</span></div></div>`;
  if(Object.keys(h2h).length)h+=`<div class="scroll"><table><thead><tr><th>Head to head</th><th>W–L</th></tr></thead><tbody>${Object.entries(h2h).map(([id,r])=>`<tr><td>${esc(pn(id))}</td><td>${r.w}–${r.l}</td></tr>`).join('')}</tbody></table></div>`;
  if(done.length)h+=`<h3>Finished</h3><ul class="gl">${done.slice(0,30).map(gameRow).join('')}</ul>`;
  return h+`<p class="mut">Signed in as <b>${esc((players.find(p=>p.id===me)||{}).display||'')}</b> · <button class="ghost" data-o="signout" style="min-height:36px;padding:2px 10px">Sign out</button></p>`}
const gameDesc=st=>st.mode==='drill'?`Two-minute drill · ${st.drives||1} drive${(st.drives||1)>1?'s':''} each`:st.mode==='shoot'?'Overtime shootout':`${st.N||5} possessions each`;
function newV(){const me=MY(),opts=players.filter(p=>p.id!==me);
  const cs=i=>`<select class="sel" id="cc${i}">${PRESET.map(([v,l])=>`<option value="${esc(v)}"${v===CU_DEF[i]?' selected':''}>${l}</option>`).join('')}</select>`;
  return `<section class="setup"><h3>Challenge a friend</h3>
  ${opts.length?`<label for="cop">Opponent</label><select id="cop">${opts.map(p=>`<option value="${p.id}">${esc(p.display)}</option>`).join('')}</select>`:'<p class="note">No one else has an account yet. Send your friends the link and have them create one.</p>'}
  <label for="ctoss">If you win the coin toss</label><select id="ctoss"><option value="receive">Receive the opening kickoff</option><option value="kick">Kick off</option></select>
  <label for="chome">You are</label><select id="chome"><option value="me">Home (right side)</option><option value="them">Away (left side)</option></select>
  <label for="cmode">Game mode</label><select id="cmode"><option value="game">Full game</option><option value="drill">Two-minute drill</option><option value="shoot">Overtime shootout</option></select>
  <label for="cn">Possessions each (full game) or drives each (two-minute drill)</label><select id="cn"><option value="5">5 possessions</option><option value="10">10 possessions</option><option value="1">1 drive</option><option value="2">2 drives</option><option value="3">3 drives</option></select>
  <label for="cteam">Your NFL team</label><select id="cteam"><option value="random">Random</option><option value="">None</option>${TEAMS.slice().sort((x,y)=>x[2].localeCompare(y[2])).map(t=>`<option value="${t[0]}">${t[2]}</option>`).join('')}</select>
  <label>The three custom squares</label><div class="cus">${[0,1,2].map(i=>`<div><span class="mut">White ${CUSTOM[i][0]+1} · Green ${CUSTOM[i][1]+1}</span>${cs(i)}</div>`).join('')}</div>
  <label for="cwx">Weather (just for looks)</label><select id="cwx"><option value="random">Random</option>${WXK.map(k=>`<option value="${k}">${WX[k]}</option>`).join('')}</select>
  <p class="mut">Who receives first is decided by a dice roll when they accept.</p>
  <div class="row"><button class="pri" data-o="send" ${opts.length?'':'disabled'}>Send challenge</button><button class="ghost" data-o="lobby">Back</button></div></section>`}
function planV(){const P=planOf(mySide()),cb=(n,on)=>CONDS.map(([v,l])=>`<label class="ck"><input type="checkbox" name="${n}" value="${v}"${on.includes(v)?' checked':''}> ${l}</label>`).join('');
  return `<section class="setup"><h3>Your defensive game plan</h3><p class="mut">When ${esc(S.names[1-mySide()])} have the ball, the app makes these calls for you, before each snap. Blitzes and audibles come out of your game totals.</p>
  <h3>Blitz when</h3><div class="cks">${cb('pb',P.blitz.on)}</div>
  <label for="pbt">Blitz type</label><select id="pbt"><option value="dice"${P.blitz.type==='dice'?' selected':''}>One green die only (both near the goal line)</option><option value="cross"${P.blitz.type==='cross'?' selected':''}>Cross out their best square</option></select>
  <h3>Defensive audible when</h3><div class="cks">${cb('pa',P.aud.on)}</div>
  <label for="par">Make them use row</label><select id="par"><option value="worst"${P.aud.row==='worst'?' selected':''}>The worst row for them</option>${[1,2,3,4,5,6].map(r=>`<option value="${r}"${String(P.aud.row)===String(r)?' selected':''}>Row ${r}</option>`).join('')}</select>
  <label for="ph">Offensive holding</label><select id="ph"><option value="reroll"${P.hold==='reroll'?' selected':''}>Make them reroll, take the worse result</option><option value="accept"${P.hold==='accept'?' selected':''}>Just take the penalty</option></select>
  <label for="pc">Challenge flag <span class="mut">(5–6 overturns, 1–4 costs a timeout)</span></label><select id="pc"><option value="never"${P.chal==='never'?' selected':''}>Don't challenge</option><option value="td"${P.chal==='td'?' selected':''}>Challenge their touchdown</option></select>
  <div class="row"><button class="pri" data-o="savePlan">Save game plan</button><button class="ghost" data-o="tab" data-v="game">Back</button></div></section>`}
// Offense's view of the defensive call for this snap.
function callNote(dc){if(!dc)return '';const d=1-S.off,b=[];
  if(dc.aud)b.push(`defensive audible: you must use <b>row ${dc.aud}</b>`);
  if(dc.blitz==='dice')b.push(`blitz: ${S.pos>=95?'you must roll <b>both green dice</b>':'<b>one green die</b> only'}`);
  if(dc.blitz==='cross')b.push(`blitz: <b>White ${dc.cross[0]+1} · Green ${dc.cross[1]+1}</b> is crossed out (no gain if rolled)`);
  return b.length?`<div class="note">${nm(d)} ${b.join(' · ')}</div>`:''}
function myPanel(){const o=S.off,d=1-o,ph=S.phase,me=mySide();
  if(rolling)return `<div class="prompt" id="rollbox">${rollHTML()}</div>`;
  if(S.handoff===me){const tr=S.rr&&rrBy()===me&&S.to[me]>0;
    const nxt=S.names[1-me],why=ph==='kret'||ph==='pret'?`${esc(nxt)} now chooses: fair catch or return. That starts their possession.`:ph==='pat'?`${esc(nxt)} scored: they take the extra point and kick off.`:`${esc(nxt)} takes over from here.`;
    return `<div class="prompt"><p class="big">Your possession is over</p><p class="mut">${why}</p>${recap(6)}
    <div class="row"><button class="pri" data-o="handoff">Hand the ball to ${esc(S.names[1-me])}</button>${tr?`<button data-o="reroll">Timeout: erase that roll<small> (${S.rr.tos&&S.rr.by==null?'2nd in a row = turnover':S.to[me]+' left'})</small></button>`:''}</div></div>`}
  if(ph==='play'){const dc=S.hold?null:dcall(),gl=S.pos>=95,need=fgNeed(100-S.pos),bl=dc&&dc.blitz==='dice',ar=S.audRow;
    let h=`<div class="sit"><b>${nm(o)} ball · ${ord(S.down)} & ${S.tgt>=100?'Goal':S.tgt-S.pos}</b><span>at ${yl(S.pos)}</span></div>${callNote(dc)}`;
    if(S.hold)h+=`<div class="note">Holding: ${nm(d)} made you reroll. Roll again; they'll take the reroll or the penalty, whichever is worse for you.</div>`;
    if(ar)return h+`<div class="prompt"><p class="big">Audible: row ${ar}</p><p>Now roll the green dice.</p><div class="dgrid">${dbtn('audGo',1,'g','1 green','columns 1–6',bl&&gl)}${dbtn('audGo',2,'gg','2 green','columns 2–12',bl&&!gl)}</div></div>`;
    if(gtab==='aud')return h+`<div class="prompt"><p class="big">Audible: pick your row</p>${dc&&dc.aud?`<p class="mut">${nm(d)} called a defensive audible too, so there's a dice-off: high roll picks the row.</p>`:''}<div class="row">${[1,2,3,4,5,6].map(r=>`<button data-o="audRow" data-v="${r}">Row ${r}</button>`).join('')}</div><div class="row"><button class="ghost" data-o="tab" data-v="game">Cancel</button></div></div>`;
    h+=`<div class="prompt"><p class="big">Tap the dice to roll</p><div class="dgrid">
      ${dbtn('play',1,'wg','White + 1 green','smaller gains, columns 1–6',bl&&gl)}
      ${dbtn('play',2,'wgg','White + 2 green','bigger plays, columns 2–12',bl&&!gl)}
      ${gl?dbtn('play',0,'w','White only','column 1, inside the 5',bl):''}</div>
      <div class="row">${S.hold?'':`<button data-o="punt">Punt</button><button data-o="fg" ${need?'':'disabled'}>Field goal<small> ${need?need+'+':'out of range'}</small></button>
      <button data-o="tab" data-v="trick" ${S.trick[o]?'':'disabled'}>Trick play<small> ${S.trick[o]} left</small></button>
      <button class="ghost" data-o="aud" ${S.aud[o]&&!(dc&&dc.aud&&false)?'':'disabled'}>Audible<small> ${S.aud[o]} left</small></button>
      <button class="ghost" data-o="hint" ${S.hint[o]?'':'disabled'}>Coach hint<small> ${S.hint[o]} left</small></button>`}
      ${S.rr&&rrBy()===o&&S.to[o]>0&&!S.hold?`<button class="ghost" data-o="reroll">Timeout: erase last roll<small> ${S.rr.tos?'2nd in a row = turnover':S.to[o]+' left'}</small></button>`:''}
      ${S.score[o]>S.score[d]&&left(d)===0?`<button class="ghost" data-o="kneel">Kneel it out</button>`:''}</div></div>`;
    if(gtab==='trick')h=h.replace(/<div class="prompt"><p class="big">Roll[\s\S]*$/,'')+`<div class="prompt"><p class="big">Trick play · ${S.trick[o]} left</p><div class="tk">
      <button data-o="trick" data-v="qb"><b>QB sneak</b><span>White die: 2–6 gains 1 yard, 1 is stopped</span></button>
      <button data-o="trick" data-v="hm"><b>Hail Mary</b><span>Two green dice: 11–12 touchdown, 2–3 intercepted, else incomplete</span></button>
      <button data-o="trick" data-v="fp" ${S.down===4?'':'disabled'}><b>Fake punt</b><span>${S.down===4?'White die: 5–6 moves the chains, else turnover':'4th down only'}</span></button></div>
      <div class="row"><button class="ghost" data-o="tab" data-v="game">Cancel</button></div></div>`;
    return h}
  if(ph==='kickoff'&&S.last)return `<div class="prompt"><p class="big">You're out of possessions, down ${S.score[d]-S.score[o]}</p><p>Recover an onside kick for a bonus possession. Miss it and the game is over.</p><div class="row"><button class="pri" data-o="onside">Try the onside kick</button><button class="ghost" data-o="concede">End the game</button></div></div>`;
  if(ph==='kickoff'||ph==='free')return `<div class="sit"><b>${ph==='free'?'Free kick after the safety':'Kick off'}</b><span>from ${ph==='free'?'your own 20':'the 50'}</span></div><div class="prompt"><div class="dgrid">${dbtn('kick',1,'g','1 green die','shorter kick')}${dbtn('kick',2,'gg','2 green dice','longer kick, 12 rerolls')}</div>${ph==='kickoff'?'<div class="row"><button data-o="onside">Onside kick</button></div>':''}${kv(ph==='free'?'free':'kick',ph==='free'?20:50)}</div>`;
  if(ph==='punt')return `<div class="sit"><b>Punt</b><span>from ${yl(S.pos)}</span></div><div class="prompt"><div class="dgrid">${dbtn('puntRoll',1,'g','1 green die','shorter punt')}${dbtn('puntRoll',2,'gg','2 green dice','longer punt, 12 is blocked')}</div><div class="row"><button class="ghost" data-o="cancel">Cancel</button></div>${kv('punt',S.pos)}</div>`;
  if(ph==='kret'||ph==='pret')return `<div class="sit"><b>Your possession</b><span>${esc(S.names[o])} ${S.kind==='blk'?'had a punt blocked':ph==='kret'?'kicked off to you':S.kind==='free'?'free-kicked to you':'punted to you'} · ball at ${yl(S.spot)}</span></div><div class="prompt"><div class="row">${ph==='kret'?'<button data-o="fair">Fair catch: own 25</button>':`<button data-o="take">Take it at ${yl(S.spot)}</button>`}</div><p class="mut">Or return it:</p><div class="dgrid">${dbtn('ret',1,'wg','White + 1 green','safer return')}${dbtn('ret',2,'wgg','White + 2 green','bigger return')}</div></div>`;
  if(ph==='pat')return `<div class="prompt"><p class="big">Touchdown! ${mustTwo()?'Go for two':'Try for 1 or 2'}</p><div class="dgrid">${mustTwo()?'':dbtn('pat','xp','w','Extra point','white die: 2–6 good')}${dbtn('pat','tp','w','Two-point try','white die: 2, 4, 6 good')}</div></div>`;
  if(ph==='toq')return `<div class="prompt"><p class="big">TO rolled on ${sit()}</p><p>Spend a timeout to erase it and replay the down, or it's a turnover.${S.tos?' You just used one, so a second in a row is also a turnover.':''}</p><div class="row"><button class="pri" data-o="useTO">Use timeout (${S.to[o]} left)</button><button class="bad" data-o="eatTO">Turnover</button></div></div>`;
  if(ph==='fg'||ph==='trick'||ph==='tqb'||ph==='thm'||ph==='tfp'||ph==='onside'||ph==='chal')return `<div class="prompt"><p>Something was interrupted.</p><div class="row"><button data-o="cancel">Back to the snap</button></div></div>`;
  return ''}
// The kick table for reference (not tappable online: the app rolls).
const kv=(k,pos)=>krow(k,pos).replace(/data-a="\w+"/g,'data-a="x" tabindex="-1"');
function recap(n){const seen=(S.seen||{})[MY()]||0,from=Math.max(0,S.log.length-n);const rows=S.log.slice(from).reverse();
  return `<ul class="log">${rows.map(e=>`<li class="${e.k}"><span>${e.team==null?'':nm(e.team)}</span><span>${esc(e.t)}</span></li>`).join('')}</ul>`}
function gameV(){const me=mySide(),o=S.off;
  const top=`<section class="sb">${team(0)}<div class="mid">${S.m?modeMid():''}<small>${S.ot?'Overtime '+S.ot:WX[S.wx||'clear']}</small></div>${team(1)}</section>`+momV();
  if(gtab==='box')return top+'<h3>Box score</h3>'+stats()+diceSec(S.dice,S.names,S.nfl);
  if(gtab==='log')return top+'<h3>Play by play</h3>'+logv();
  let h=top+field()+lastRollV();
  if(rolling)h+=myPanel(); // the dice tray comes first, even on the last play
  else if(G.status==='over'||S.phase==='over'){const w=S.score[0]>S.score[1]?0:1;h+=`<div class="prompt"><p class="big">Final: ${nm(w)} win ${S.score[w]}–${S.score[1-w]}</p><div class="row"><button class="pri" data-o="tab" data-v="box">Box score</button><button data-o="lobby">Back to games</button></div></div>`}
  else if(myTurn()||rolling)h+=myPanel();
  else if(G.p0!==MY()&&G.p1!==MY())h+=`<div class="prompt"><p class="big">${esc(pn(G.turn))} to play</p></div>`;
  else{const seen=(S.seen||{})[MY()]||0,news=S.log.slice(seen);
    h+=`<div class="prompt"><p class="big">${esc(pn(G.turn))}'s turn</p><p class="mut">You'll get a notification when it's back to you.</p>${news.length?`<h3>Since your last turn</h3><ul class="log">${news.slice().reverse().map(e=>`<li class="${e.k}"><span>${e.team==null?'':nm(e.team)}</span><span>${esc(e.t)}</span></li>`).join('')}</ul>`:''}
    <div class="row"><button data-o="plan">Your defensive game plan</button><button class="ghost" data-o="refresh">Refresh</button></div></div>`}
  if(myTurn()&&!rolling)h+=`<div class="row"><button class="ghost" data-o="plan">Your defensive game plan</button></div>`;
  return h+`<div class="ochart" aria-label="Stats Chart (the dice pick the square)">${chart('x').replace(/<button /g,'<button tabindex="-1" aria-disabled="true" ')}</div>`}
render=function(){
  document.querySelector('.wrap').classList.remove('wide');
  if(!ses){nav([['local','Local']]);app.innerHTML=loginV();wxPaint();return}
  if(view==='game'&&G&&S){tab='game';nav([['tab:game','Game',gtab==='game'||gtab==='aud'||gtab==='trick'],['tab:box','Box score',gtab==='box'],['tab:log','Plays',gtab==='log'],['lobby','Games']]);
    app.innerHTML=gameV();
    // highlight the last roll and any crossed-out square on the chart
    const mark=(rc,c)=>{if(!rc)return;const b=app.querySelector(`.chart [data-r="${rc[0]}"][data-c="${rc[1]}"]`);if(b)b.classList.add(c)};
    if(S.lastRoll)mark([S.lastRoll.r,S.lastRoll.c],'last');if(S.dcall&&S.dcall.cross&&S.phase==='play')mark(S.dcall.cross,'xx');
    wxPaint();return}
  tab='online';nav([['lobby','Games',view==='lobby'],['local','Local']]);
  if(view==='plan'&&G){app.innerHTML=planV();return}
  if(view==='new'){app.innerHTML=newV();return}
  view='lobby';app.innerHTML=lobbyV();wxPaint()};

/* ---------- taps ---------- */
document.addEventListener('click',e=>{const b=e.target.closest('[data-o]');if(!b||b.disabled)return;let a=b.dataset.o,v=b.dataset.v;
  if(a.startsWith('tab:')){v=a.slice(4);a='tab'}
  if(a==='signin')return signIn(false);if(a==='signup')return signIn(true);
  if(a==='send')return sendChallenge();if(a==='accept')return tossSheet(v);if(a==='decline')return answer(v,false);
  if(a==='cancelCh')return cancelCh(v);if(a==='savePlan')return savePlan();
  if(O[a])O[a](v)});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.target.id==='lp'||e.target.id==='lu'))signIn(false)});

/* ---------- start ---------- */
if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))navigator.serviceWorker.register('../sw.js').catch(()=>{});
(async()=>{const q=new URLSearchParams(location.search);
  if(!ses){view='login';render();return}
  try{players=await api('profiles?select=id,username,display&order=display')}catch(e){}
  if(!ses){render();return}
  if(q.get('game'))await openGame(q.get('game'));else if(q.get('league'))await openLeague(q.get('league'));else if(q.get('tab')==='friends'){await loadLobby();goTab('friends')}else await loadLobby()})();
// Read-only handle for automated tests.
window.__fd={get G(){return G},get S(){return S},get busy(){return busy},myTurn,openGame,loadLobby};
