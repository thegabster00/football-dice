/* ===================== App shell (iPhone-style) =====================
   A top bar with a back arrow and title, a bottom tab bar (Games, Leagues, Friends, Rules, Me),
   friends with online status, and cleaner list rows. Screens: tabs, plus pushed screens with a back arrow. */
let newFrom='lobby',friendsRows=[],seen={},fedit=false,fq='',preOpp=null,gameFrom='lobby';
const TABV=['lobby','leagues','friends','rules','me'];
const IC={
  dice:'<path d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><circle cx="8.5" cy="8.5" r="1.3" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/>',
  trophy:'<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>',
  people:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  book:'<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5v-15zM4 19.5A1.5 1.5 0 0 0 5.5 21H20"/><path d="M8 7h8M8 10.5h6"/>',
  person:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  bell:'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 20a2 2 0 0 0 3.4 0"/>',
  back:'<path d="M15 5l-7 7 7 7"/>',refresh:'<path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/>',plus:'<path d="M12 5v14M5 12h14"/>',chev:'<path d="M9 5l7 7-7 7"/>'};
const svg=(k,s=24)=>`<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;
const av=id=>{const n=pn(id)||'?';let h=0;for(const c of String(id))h=(h*31+c.charCodeAt(0))|0;return `<i class="av" style="--h:${Math.abs(h)%360}">${esc(n.trim()[0]||'?').toUpperCase()}</i>`};

/* ---------- presence and friends ---------- */
const ONLINE_MS=2.5*60e3;
function lastSeen(id){const t=seen[id];if(!t)return {on:false,txt:'Not seen yet'};const ms=Date.now()-new Date(t).getTime();
  if(ms<ONLINE_MS)return {on:true,txt:'Online'};const m=Math.round(ms/60e3),h=Math.round(ms/36e5),d=Math.round(ms/864e5);
  return {on:false,txt:m<60?`Last seen ${m}m ago`:h<24?`Last seen ${h}h ago`:d===1?'Last seen yesterday':d<7?`Last seen ${d} days ago`:`Last seen ${new Date(t).toLocaleDateString(undefined,{month:'short',day:'numeric'})}`}}
async function touch(){if(!ses||document.hidden)return;try{await api('rpc/fd_touch',{method:'POST',body:'{}'})}catch(e){}}
setInterval(touch,60e3);touch();document.addEventListener('visibilitychange',touch);
async function loadFriends(){try{const [f,s]=await Promise.all([api('friends?select=*'),api('profiles?select=id,last_seen')]);friendsRows=f||[];seen=Object.fromEntries((s||[]).map(x=>[x.id,x.last_seen]))}catch(e){friendsRows=[]}}
const myFriends=()=>friendsRows.filter(f=>f.status==='accepted').map(f=>f.a===MY()?f.b:f.a);
const incoming=()=>friendsRows.filter(f=>f.status==='pending'&&f.b===MY());
const outgoing=()=>friendsRows.filter(f=>f.status==='pending'&&f.a===MY());
async function addFriend(id){const theirs=incoming().find(f=>f.a===id);
  try{if(theirs)await api(`friends?a=eq.${id}&b=eq.${MY()}`,{method:'PATCH',body:JSON.stringify({status:'accepted'})});
    else await api('friends',{method:'POST',body:JSON.stringify({a:MY(),b:id})});toast(theirs?`You and ${pn(id)} are friends`:`Friend request sent to ${pn(id)}`);nudge([id],{what:'friends'});pushTo({to:id,kind:theirs?'friend_accept':'friend_request'})}catch(e){toast(e.message)}
  await loadFriends();render()}
async function acceptFriend(id){try{await api(`friends?a=eq.${id}&b=eq.${MY()}`,{method:'PATCH',body:JSON.stringify({status:'accepted'})});toast(`You and ${pn(id)} are friends`);nudge([id],{what:'friends'});pushTo({to:id,kind:'friend_accept'})}catch(e){toast(e.message)}await loadFriends();render()}
async function removeFriend(id){try{await api(`friends?or=(and(a.eq.${MY()},b.eq.${id}),and(a.eq.${id},b.eq.${MY()}))`,{method:'DELETE'});nudge([id],{what:'friends'})}catch(e){toast(e.message)}await loadFriends();render()}

/* ---------- list rows ---------- */
const rowBtn=(attrs,id,title,sub,right,cls='')=>`<li><button class="lr ${cls}" ${attrs}>${id?av(id):''}<span>${title}${sub?`<small>${sub}</small>`:''}</span>${right||''}<i class="chev">${svg('chev',18)}</i></button></li>`;
gameRow=function(g){const me=MY(),opp=g.p0===me?g.p1:g.p0,s=g.state,mi=g.p0===me?0:1,sc=s&&s.score?`${s.score[mi]}–${s.score[1-mi]}`:'';
  const lg=g.league_id&&leagues.find(l=>l.id===g.league_id),stage=(g.settings||{}).stage==='playoff'?'Playoffs':lg?'League':'';
  const st=g.status==='over'?(s&&s.score&&s.score[mi]>s.score[1-mi]?['Won','w']:['Lost','l']):!s?['Kick off','y']:g.turn===me?['Your turn','y']:['Their turn',''];
  const sub=[sc,lg?esc(lg.name)+(stage==='Playoffs'?' · playoffs':''):'',s&&s.poss&&g.status!=='over'?`Poss ${Math.min(s.poss[mi],s.N+(s.ot||0))}/${s.N}`:''].filter(Boolean).join(' · ');
  return rowBtn(`data-o="open" data-v="${g.id}"`,opp,`<span>${esc(pn(opp))}</span>`,sub,`<b class="pill ${st[1]}">${st[0]}</b>`)};

/* ---------- tab screens ---------- */
function gamesV(){const me=MY(),act=list.filter(g=>g.status==='active'),mine=act.filter(g=>g.turn===me||!g.state),theirs=act.filter(g=>g.turn!==me&&g.state),
  inc=list.filter(g=>g.status==='pending'&&g.created_by!==me),out=list.filter(g=>g.status==='pending'&&g.created_by===me),done=list.filter(g=>g.status==='over'&&g.state);
  let h=`<button class="cta" data-o="new">${svg('plus',20)} New challenge</button>`;
  const notifOn=typeof Notification!=='undefined'&&ls.get('fdo.push')&&Notification.permission==='granted';
  if(!notifOn)h+=`<div class="tip">${!isStandalone()&&/iPhone|iPad/.test(navigator.userAgent)?'To get turn notifications, add this app to your Home Screen (Share → Add to Home Screen) and open it from there.':'Get a notification when it’s your turn.'} ${isStandalone()||!/iPhone|iPad/.test(navigator.userAgent)?'<button class="link" data-o="push">Turn on</button>':''}</div>`;
  if(inc.length)h+=`<h3 class="sh">Challenges for you</h3>${inc.map(g=>`<div class="card ch-in"><div class="who">${av(g.created_by)}<span><b>${esc(pn(g.created_by))}</b><small>${g.settings.N||5} possessions · you're ${g.p1===me?'home':'away'}</small></span></div>
    <label class="mut" for="at-${g.id}">Your NFL team</label><select class="sel" id="at-${g.id}"><option value="random">Random</option><option value="">None</option>${TEAMS.slice().sort((x,y)=>x[2].localeCompare(y[2])).map(t=>`<option value="${t[0]}">${t[2]}</option>`).join('')}</select>
    <div class="two"><button class="bad" data-o="decline" data-v="${g.id}">Decline</button><button class="pri" data-o="accept" data-v="${g.id}">Accept</button></div></div>`).join('')}`;
  h+=`<h3 class="sh">Your turn</h3>${mine.length?`<ul class="list">${mine.map(gameRow).join('')}</ul>`:'<p class="empty">Nothing waiting on you.</p>'}`;
  if(theirs.length)h+=`<h3 class="sh">Waiting on them</h3><ul class="list">${theirs.map(gameRow).join('')}</ul>`;
  if(out.length)h+=`<h3 class="sh">Challenges you sent</h3><ul class="list">${out.map(g=>{const o=g.p0===me?g.p1:g.p0;return `<li><div class="lr">${av(o)}<span>${esc(pn(o))}<small>Waiting for an answer</small></span><button class="ghost sm" data-o="cancelCh" data-v="${g.id}">Cancel</button></div></li>`}).join('')}</ul>`;
  if(done.length)h+=`<details class="fold"><summary>Finished games (${done.length})</summary><ul class="list">${done.slice(0,40).map(gameRow).join('')}</ul></details>`;
  return h}
function leaguesV(){const me=MY();
  return `<div class="two"><button class="cta" data-l="new">${svg('plus',20)} Create</button><button class="cta alt" data-l="join">Join with code</button></div>
  ${leagues.length?`<ul class="list">${leagues.map(l=>rowBtn(`data-l="open" data-v="${l.id}"`,null,`<span class="lgname">${svg('trophy',20)} ${esc(l.name)}</span>`,{open:'Signing up',season:'Regular season',playoffs:'Playoffs',done:'Finished'}[l.status]+(l.owner===me?' · you run it':''),'')).join('')}</ul>`:'<p class="empty">You’re not in a league yet. Create one and share its code, or join a friend’s.</p>'}`}
// Search results only (typing redraws just this part, so the keyboard stays up).
function friendResults(){const me=MY(),known=new Set([...myFriends(),...incoming().map(f=>f.a),...outgoing().map(f=>f.b),me]),q=fq.trim().toLowerCase();if(!q)return '';
  const found=players.filter(p=>!known.has(p.id)&&(p.username.includes(q)||p.display.toLowerCase().includes(q))).slice(0,20);
  return found.length?`<ul class="list">${found.map(p=>`<li><div class="lr">${av(p.id)}<span>${esc(p.display)}<small>@${esc(p.username)}</small></span><button class="pri sm" data-n="add" data-v="${p.id}">Add</button></div></li>`).join('')}</ul>`:'<p class="empty">No one by that name. They need to create an account first.</p>'}
function friendsV(){const me=MY(),fr=myFriends().sort((a,b)=>(lastSeen(b).on-lastSeen(a).on)||String(seen[b]||'').localeCompare(String(seen[a]||''))),inc=incoming(),out=outgoing(),known=new Set([...fr,...inc.map(f=>f.a),...out.map(f=>f.b),me]);
  let h=`<div class="search">${svg('people',18)}<input id="fq" type="search" placeholder="Add a friend by username" autocapitalize="none" autocorrect="off" autocomplete="off" value="${esc(fq)}"></div><div id="fres">${friendResults()}</div>`;
  if(inc.length)h+=`<h3 class="sh">Friend requests</h3><ul class="list">${inc.map(f=>`<li><div class="lr">${av(f.a)}<span>${esc(pn(f.a))}<small>wants to be friends</small></span><button class="ghost sm" data-n="rm" data-v="${f.a}">Decline</button><button class="pri sm" data-n="acc" data-v="${f.a}">Accept</button></div></li>`).join('')}</ul>`;
  h+=`<h3 class="sh">Friends${fr.length?` · ${fr.filter(id=>lastSeen(id).on).length} online`:''}${fr.length?`<button class="link" data-n="edit">${fedit?'Done':'Edit'}</button>`:''}</h3>`;
  h+=fr.length?`<ul class="list">${fr.map(id=>{const s=lastSeen(id);return `<li><div class="lr">${av(id)}<span>${esc(pn(id))}<small class="${s.on?'on':''}"><i class="dot${s.on?' on':''}"></i>${s.txt}</small></span>${fedit?`<button class="bad sm" data-n="rm" data-v="${id}">Remove</button>`:`<button class="pri sm" data-n="ch" data-v="${id}">Challenge</button>`}</div></li>`}).join('')}</ul>`:'<p class="empty">No friends yet. Search for someone’s username above.</p>';
  if(out.length)h+=`<h3 class="sh">Requests you sent</h3><ul class="list">${out.map(f=>`<li><div class="lr">${av(f.b)}<span>${esc(pn(f.b))}<small>Pending</small></span><button class="ghost sm" data-n="rm" data-v="${f.b}">Cancel</button></div></li>`).join('')}</ul>`;
  return h}
function meV(){const me=MY(),p=players.find(x=>x.id===me)||{},done=list.filter(g=>g.status==='over'&&g.state);
  const fin=done.map(g=>{const t=g.p0===me?0:1;return {w:g.state.score[t]>g.state.score[1-t],opp:g.p0===me?g.p1:g.p0,pf:g.state.score[t],pa:g.state.score[1-t]}});
  const W=fin.filter(x=>x.w).length,h2h={};fin.forEach(x=>{const r=h2h[x.opp]||(h2h[x.opp]={w:0,l:0});x.w?r.w++:r.l++});
  const notifOn=typeof Notification!=='undefined'&&ls.get('fdo.push')&&Notification.permission==='granted';
  return `<div class="card prof">${av(me)}<span><b>${esc(p.display||'')}</b><small>@${esc(p.username||'')}</small></span></div>
  <div class="stats3"><div><b>${W}–${fin.length-W}</b><span>Record</span></div><div><b>${pg(fin.reduce((a,x)=>a+x.pf,0),fin.length)}</b><span>Points / game</span></div><div><b>${pg(fin.reduce((a,x)=>a+x.pa,0),fin.length)}</b><span>Allowed / game</span></div></div>
  ${Object.keys(h2h).length?`<h3 class="sh">Head to head</h3><ul class="list">${Object.entries(h2h).map(([id,r])=>`<li><div class="lr">${av(id)}<span>${esc(pn(id))}</span><b class="pill">${r.w}–${r.l}</b></div></li>`).join('')}</ul>`:''}
  ${hoursv().replace('<h3>','<h3 class="sh">')}
  <h3 class="sh">Settings</h3><ul class="list">
  <li><button class="lr" data-o="push">${svg('bell',20)}<span>Turn notifications<small>${notifOn?'On for this device':'Off: tap to turn on'}</small></span><i class="chev">${svg('chev',18)}</i></button></li>
  <li><button class="lr" data-n="snd">${svg('bell',20)}<span>Sound effects<small>${muted()?'Off: tap to turn on':'On'}</small></span><i class="chev">${svg('chev',18)}</i></button></li>
  <li><button class="lr" data-o="local">${svg('dice',20)}<span>Switch to Local<small>One device, real dice</small></span><i class="chev">${svg('chev',18)}</i></button></li>
  <li><button class="lr danger" data-o="signout">${svg('person',20)}<span>Sign out</span></button></li></ul>
  <p class="mut center">Football Dice · version ${APPV}</p>`}

/* ---------- the frame ---------- */
function topbar(title,back,right){return `<div class="tb-in">${back?`<button class="tb-back" data-n="back" aria-label="Back">${svg('back',22)}<span>${esc(back)}</span></button>`:'<span class="tb-side"></span>'}<h1 class="tb-t">${title}</h1>${right||'<span class="tb-side"></span>'}</div>`}
function tabbar(){const me=MY(),yt=list.filter(g=>g.status==='active'&&(g.turn===me||!g.state)).length+list.filter(g=>g.status==='pending'&&g.created_by!==me).length,fr=incoming().length;
  const cur=TABV.includes(view)?view:view==='league'||view==='lnew'||view==='ljoin'?'leagues':view==='game'&&gameFrom==='league'?'leagues':'lobby';
  return [['lobby','Games','dice',yt],['leagues','Leagues','trophy',0],['friends','Friends','people',fr],['rules','Rules','book',0],['me','Me','person',0]].map(([k,l,i,n])=>`<button data-n="tab" data-v="${k}" aria-current="${cur===k}">${svg(i,24)}${n?`<em>${n}</em>`:''}<span>${l}</span></button>`).join('')}
const TB=document.createElement('header');TB.id='topbar';const TBAR=document.createElement('nav');TBAR.id='tabbar';document.body.append(TB,TBAR);
document.body.classList.add('app');document.documentElement.classList.add('appbg');
render=function(){
  document.querySelector('.wrap').classList.remove('wide');const refresh=`<button class="tb-act" data-o="refresh" aria-label="Refresh">${svg('refresh',20)}</button>`;
  if(!ses){TB.innerHTML='';TBAR.innerHTML='';document.body.classList.add('notabs','nobar');app.innerHTML=`<div class="login-hero"><img src="icon-192.png" alt=""><h2>Football Dice</h2><p class="mut">Online</p></div>`+loginV();return}
  document.body.classList.remove('nobar');let tabs=true,h='',title='',back='',right='';
  if(view==='game'&&G&&S){tab='game';tabs=false;const me=G.p0===MY()?0:G.p1===MY()?1:-1;
    title=me<0?`${esc(S.names[0])} v ${esc(S.names[1])}`:`vs ${esc(S.names[1-me])}`;back=gameFrom==='league'?'League':'Games';right=refresh;
    h=`<div class="seg">${[['game','Game'],['box','Box score'],['log','Plays']].map(([k,l])=>`<button data-o="tab:${k}" aria-current="${(gtab==='aud'||gtab==='trick'?'game':gtab)===k}">${l}</button>`).join('')}</div>`+gameV();
    app.innerHTML=h;const mark=(rc,c)=>{if(!rc)return;const b=app.querySelector(`.chart [data-r="${rc[0]}"][data-c="${rc[1]}"]`);if(b)b.classList.add(c)};
    if(S.lastRoll)mark([S.lastRoll.r,S.lastRoll.c],'last');if(S.dcall&&S.dcall.cross&&S.phase==='play')mark(S.dcall.cross,'xx')}
  else{tab='online';
    if(view==='plan'&&G){title='Game plan';back='Game';tabs=false;h=planV()}
    else if(view==='new'){title='New challenge';back=newFrom==='friends'?'Friends':'Games';tabs=false;h=newV()}
    else if(view==='league'&&L){title=esc(L.name);back='Leagues';right=`<button class="tb-act" data-l="refresh" aria-label="Refresh">${svg('refresh',20)}</button>`;h=leagueV()}
    else if(view==='lnew'){title='New league';back='Leagues';tabs=false;h=lnewV()}
    else if(view==='ljoin'){title='Join a league';back='Leagues';tabs=false;h=ljoinV()}
    else if(view==='leagues'){title='Leagues';h=leaguesV()}
    else if(view==='friends'){title='Friends';h=friendsV()}
    else if(view==='rules'){title='Rules';h=rulesV(true)}
    else if(view==='me'){title='Me';h=meV()}
    else{view='lobby';title='Games';right=refresh;h=gamesV()}
    app.innerHTML=h}
  TB.innerHTML=topbar(title,back,right);TBAR.innerHTML=tabs?tabbar():'';document.body.classList.toggle('notabs',!tabs);
  // the forms' own Back buttons duplicate the top bar's
  app.querySelectorAll('.setup [data-o=lobby].ghost,.setup [data-o="tab"][data-v=game].ghost').forEach(b=>{if(/^Back$/.test(b.textContent.trim()))b.remove()});
  wxPaint()};

/* ---------- navigation ---------- */
const _openGame=openGame;
openGame=async function(id){if(view==='league')gameFrom='league';else if(view!=='game'&&view!=='plan')gameFrom='lobby';return _openGame(id)};
const _loadLobby=loadLobby;
loadLobby=async function(){const keep=TABV.includes(view)&&view!=='lobby'?view:null;await Promise.all([loadFriends(),_loadLobby()]);if(keep){view=keep;render()}};
async function goTab(k){clearInterval(poll);navSeq++;G=null;S=null;view=k;window.scrollTo(0,0);render();
  if(k==='lobby'||k==='leagues'||k==='me')await loadLobby();if(k==='friends'){await loadFriends();try{players=await api('profiles?select=id,username,display&order=display')}catch(e){}render()}}
function goBack(){window.scrollTo(0,0);
  if(view==='plan'){view='game';return render()}
  if(view==='game'){clearInterval(poll);if(gameFrom==='league'&&G&&G.league_id)return openLeague(G.league_id);return goTab('lobby')}
  if(view==='league'||view==='lnew'||view==='ljoin')return goTab('leagues');
  if(view==='new'){const f=newFrom;newFrom='lobby';return goTab(f)}
  return goTab('lobby')}
document.addEventListener('click',e=>{const b=e.target.closest('[data-n]');if(!b||b.disabled)return;const a=b.dataset.n,v=b.dataset.v;
  if(a==='tab')return goTab(v);if(a==='back')return goBack();
  if(a==='add')return addFriend(v);if(a==='acc')return acceptFriend(v);if(a==='rm')return removeFriend(v);if(a==='edit'){fedit=!fedit;return render()}
  if(a==='ch'){preOpp=v;newFrom='friends';O.new()}},true);
document.addEventListener('input',e=>{if(e.target.id==='fq'){fq=e.target.value;const r=document.getElementById('fres');if(r)r.innerHTML=friendResults()}});
// The challenge screen lists friends first and can be opened for a chosen friend.
const _newV=newV;
newV=function(){const fr=new Set(myFriends()),me=MY(),opts=players.filter(p=>p.id!==me),f=opts.filter(p=>fr.has(p.id)),o=opts.filter(p=>!fr.has(p.id)),pick=preOpp;preOpp=null;
  const op=p=>`<option value="${p.id}"${p.id===pick?' selected':''}>${esc(p.display)}</option>`;
  const sel=opts.length?`<label for="cop">Opponent</label><select id="cop">${f.length?`<optgroup label="Friends">${f.map(op).join('')}</optgroup><optgroup label="Everyone else">${o.map(op).join('')}</optgroup>`:opts.map(op).join('')}</select>`:'';
  return _newV().replace(/<label for="cop">Opponent<\/label><select id="cop">[\s\S]*?<\/select>/,sel)};

/* ---------- iPhone Home Screen gap fix ----------
   Some iOS versions size a Home Screen web app's screen short by the status bar's height when it draws under the
   status bar, so "pinned to the bottom" floats above the real bottom. Measure the gap and push the tab bar into it. */
// Only when the app draws under the status bar (top safe area > 0); with a plain status bar iOS sizes the screen right.
const topInset=()=>{const d=document.createElement('div');d.style.cssText='position:fixed;top:0;height:env(safe-area-inset-top,0px);visibility:hidden';document.body.append(d);const h=d.getBoundingClientRect().height;d.remove();return h};
function fixGap(){const sa=(matchMedia('(display-mode: standalone)').matches||navigator.standalone)&&topInset()>0,portrait=innerHeight>innerWidth;
  const full=Math.max(screen.width,screen.height),gap=sa&&portrait?Math.max(0,Math.min(80,full-innerHeight)):0;
  document.documentElement.style.setProperty('--gap',gap+'px')}
fixGap();addEventListener('resize',fixGap);addEventListener('orientationchange',()=>setTimeout(fixGap,300));

/* ---------- hero bands on the Games and Me tabs ---------- */
function myRecord(){const me=MY(),fin=list.filter(g=>g.status==='over'&&g.state).map(g=>{const t=g.p0===me?0:1;return g.state.score[t]>g.state.score[1-t]});return {w:fin.filter(Boolean).length,l:fin.filter(x=>!x).length}}
function heroGames(){const me=MY(),p=players.find(x=>x.id===me)||{},r=myRecord(),wait=list.filter(g=>g.status==='active'&&(g.turn===me||!g.state)).length,live=list.filter(g=>g.status==='active').length,hr=new Date().getHours();
  return `<div class="hero"><div class="hi">${av(me)}<span><small>${hr<12?'Good morning':hr<18?'Good afternoon':'Good evening'}</small><b>${esc(p.display||'')}</b></span></div>
  <div class="hs"><div><b>${wait}</b><span>Your turn</span></div><div><b>${live}</b><span>Live games</span></div><div><b>${r.w}–${r.l}</b><span>Record</span></div></div>
  <button class="cta" data-o="new">${svg('plus',20)} New challenge</button></div>`}
const _gamesV=gamesV;
gamesV=function(){return heroGames()+_gamesV().replace(/^<button class="cta" data-o="new">[\s\S]*?<\/button>/,'')};
const _meV=meV;
meV=function(){const me=MY(),p=players.find(x=>x.id===me)||{},r=myRecord();
  return `<div class="hero"><div class="hi">${av(me)}<span><b>${esc(p.display||'')}</b><small>@${esc(p.username||'')}</small></span></div></div>`+_meV().replace(/^<div class="card prof">[\s\S]*?<\/div>/,'')};
// Large titles on the main tabs, like iOS.
const _render2=render;
render=function(){_render2();const tabs=ses&&!document.body.classList.contains('notabs')&&TABV.includes(view);document.body.classList.toggle('lgt',!!tabs);
  if(tabs){const t=TB.querySelector('.tb-t');if(t)t.textContent={lobby:'Games',leagues:'Leagues',friends:'Friends',rules:'Rules',me:'Me'}[view];
    // one tap back to Local from any main tab
    const inn=TB.querySelector('.tb-in'),right=inn&&inn.lastElementChild;if(inn){const w=document.createElement('div');w.className='tb-right';
      w.innerHTML=`<button class="tb-local" data-o="local" aria-label="Switch to Local">${svg('dice',16)}<span>Local</span></button>`;if(right&&right.matches('.tb-act'))w.append(right);else if(right)right.remove();inn.append(w)}}}

/* ---------- staying fresh without reinstalling ----------
   A Home Screen app is paused in the background, not reloaded, so: refresh the data when it comes back and every
   30 seconds on the main tabs, pull down to refresh, and load a newer version of the app when one is on the site. */
let lastFresh=0;
async function lobbyData(){try{const [p,all,lg]=await Promise.all([api('profiles?select=id,username,display&order=display'),api('games?select=*&order=updated_at.desc&limit=300'),api('leagues?select=*&order=created_at.desc').catch(()=>leagues)]);
  players=p;list=all.filter(g=>g.p0===MY()||g.p1===MY());leagues=lg||[]}catch(e){}}
async function refreshAll(){if(!ses||busy||rolling)return;const a=document.activeElement;if(a&&/INPUT|SELECT|TEXTAREA/.test(a.tagName))return;
  lastFresh=Date.now();
  // Data only: never change the screen (the player may have opened a game while this was loading).
  if(TABV.includes(view)){await Promise.all([loadFriends(),lobbyData()]);if(TABV.includes(view))render()}
  else if(view==='league'&&L)await openLeague(L.id)}
setInterval(()=>{if(!document.hidden&&TABV.includes(view))refreshAll()},10e3); // backup for live updates on the main tabs
async function checkUpdate(){try{const r=await fetch('online.html?fresh='+Date.now(),{cache:'no-store'});const v=/const APPV='([^']+)'/.exec(await r.text());
  // only for a newer version number, and at most once a minute (the site can briefly serve an older copy right after an update)
  const last=+(sessionStorage.getItem('fdo.upd')||0);if(v&&parseInt(v[1])>parseInt(APPV)&&Date.now()-last>60e3&&!busy&&!rolling){sessionStorage.setItem('fdo.upd',Date.now());toast('Updating to the latest version…');const reg=await navigator.serviceWorker?.getRegistration();await reg?.update().catch(()=>{});setTimeout(()=>location.reload(),600);return true}}catch(e){}return false}
document.addEventListener('visibilitychange',async()=>{if(document.hidden)return;if(await checkUpdate())return;if(Date.now()-lastFresh>5e3)refreshAll()});
setTimeout(checkUpdate,4000);
// Pull down from the top of a list to refresh.
(()=>{let y0=null,pulled=0;const ind=document.createElement('div');ind.id='ptr';ind.innerHTML=svg('refresh',20);document.body.append(ind);
  addEventListener('touchstart',e=>{y0=scrollY<=0&&e.touches.length===1&&(TABV.includes(view)||view==='league'||view==='game')?e.touches[0].clientY:null;pulled=0},{passive:true});
  addEventListener('touchmove',e=>{if(y0==null)return;pulled=Math.max(0,e.touches[0].clientY-y0);ind.style.opacity=Math.min(1,pulled/70);ind.style.transform=`translate(-50%,${Math.min(pulled,90)*0.6}px) rotate(${pulled*3}deg)`},{passive:true});
  addEventListener('touchend',async()=>{if(y0==null)return;const go=pulled>70;y0=null;ind.style.transform='translate(-50%,0)';ind.style.opacity=go?1:0;
    if(go){ind.classList.add('spin');if(view==='game'&&G)await openGame(G.id);else await refreshAll();ind.classList.remove('spin');ind.style.opacity=0}})})();

/* ---------- live updates ----------
   While the app is open it keeps a live connection to the server and listens on its own channel. Every action nudges
   the players it affects (a move, a challenge, a friend request, a league change), and their screen updates at once. */
const RT_HOST=SB.replace(/^https:\/\//,'');
let rtWS=null,rtBeat=null,rtTry=0,rtRef=0;
function liveConnect(){if(!ses||document.hidden)return;if(rtWS&&(rtWS.readyState===0||rtWS.readyState===1))return;
  const ws=new WebSocket(`wss://${RT_HOST}/realtime/v1/websocket?apikey=${KEY}&vsn=1.0.0`);rtWS=ws;
  ws.onopen=()=>{rtTry=0;ws.send(JSON.stringify({topic:`realtime:fd-u-${MY()}`,event:'phx_join',payload:{config:{broadcast:{self:false},presence:{key:''},postgres_changes:[],private:false}},ref:String(++rtRef),join_ref:'1'}));
    clearInterval(rtBeat);rtBeat=setInterval(()=>{if(ws.readyState===1)ws.send(JSON.stringify({topic:'phoenix',event:'heartbeat',payload:{},ref:String(++rtRef)}))},25e3)};
  ws.onmessage=m=>{let d;try{d=JSON.parse(m.data)}catch(e){return}if(d.event==='broadcast'&&d.payload&&d.payload.event==='ping')onNudge(d.payload.payload||{})};
  ws.onclose=()=>{clearInterval(rtBeat);if(rtWS===ws)rtWS=null;if(!document.hidden&&ses)setTimeout(liveConnect,Math.min(15e3,1000*2**rtTry++))}}
// Tell other players something changed (fire and forget).
function nudge(ids,msg){const to=[...new Set(ids)].filter(id=>id&&id!==MY());if(!to.length)return;
  fetch(`${SB}/realtime/v1/api/broadcast`,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({messages:to.map(id=>({topic:`fd-u-${id}`,event:'ping',payload:{...msg,from:MY()}}))})}).catch(()=>{})}
let nudgeT=null;
function onNudge(m){clearTimeout(nudgeT);nudgeT=setTimeout(async()=>{ // a burst of nudges (one per roll) becomes one refresh
  if(busy||rolling){nudgeT=setTimeout(()=>onNudge(m),400);return}
  if(m.what==='game'&&view==='game'&&G&&G.id===m.game){try{const r=await api(`games?id=eq.${G.id}&select=*`);if(r[0]&&G&&r[0].id===G.id&&r[0].version>G.version&&!busy&&!rolling){const wasMine=myTurn(),old=S&&S.log?S.log.length:0;G=r[0];S=G.state;if(S&&S.chart)C=S.chart;render();if(S&&S.log&&S.log.length>old)playFor(S.log.slice(old));if(!wasMine&&myTurn()){toast('Your ball!');snd('turn',1,1)}}}catch(e){}return}
  if(m.what==='league'&&view==='league'&&L&&L.id===m.league)return openLeague(L.id);
  if(m.what==='friends'){await loadFriends();if(view==='friends'||TABV.includes(view))render();if(view!=='friends'){const inc=incoming().some(f=>f.a===m.from),fr=myFriends().includes(m.from);toast(inc?`${pn(m.from)} sent you a friend request`:fr?`You and ${pn(m.from)} are now friends`:`${pn(m.from)} updated your friendship`)}return}
  if(TABV.includes(view))return refreshAll();
  if(m.what==='game'||m.what==='lobby')try{list=(await api('games?select=*&order=updated_at.desc&limit=300')).filter(g=>g.p0===MY()||g.p1===MY());if(view==='game'||view==='plan')return;render()}catch(e){}},150)}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)liveConnect()});
setInterval(liveConnect,10e3);liveConnect();
const _keep=keep;keep=function(d){_keep(d);setTimeout(liveConnect,100)};

/* ---------- Games tab: filter chips (Your turn / Waiting / Challenges / Finished) ---------- */
let gfilter='turn';
gamesV=function(){const me=MY(),act=list.filter(g=>g.status==='active'),mine=act.filter(g=>g.turn===me||!g.state),theirs=act.filter(g=>g.turn!==me&&g.state),
  inc=list.filter(g=>g.status==='pending'&&g.created_by!==me),out=list.filter(g=>g.status==='pending'&&g.created_by===me),done=list.filter(g=>g.status==='over'&&g.state);
  const chips=[['turn','Your turn',mine.length,mine.length>0],['wait','Waiting',theirs.length,false],['ch','Challenges',inc.length+out.length,inc.length>0],['done','Finished',done.length,false]];
  if(!['turn','wait','ch','done'].includes(gfilter))gfilter='turn';
  let h=heroGames();
  const notifOn=typeof Notification!=='undefined'&&ls.get('fdo.push')&&Notification.permission==='granted';
  if(!notifOn)h+=`<div class="tip">${!isStandalone()&&/iPhone|iPad/.test(navigator.userAgent)?'To get turn notifications, add this app to your Home Screen (Share → Add to Home Screen) and open it from there.':'Get a notification when it’s your turn.'} ${isStandalone()||!/iPhone|iPad/.test(navigator.userAgent)?'<button class="link" data-o="push">Turn on</button>':''}</div>`;
  h+=`<div class="chips" role="tablist">${chips.map(([k,l,n,hot])=>`<button role="tab" data-n="gf" data-v="${k}" aria-selected="${gfilter===k}" class="${hot?'hot':''}">${l}<b>${n}</b></button>`).join('')}</div>`;
  const empty=t=>`<p class="empty">${t}</p>`;
  if(gfilter==='turn')h+=mine.length?`<ul class="list">${mine.map(gameRow).join('')}</ul>`:empty('Nothing waiting on you.');
  if(gfilter==='wait')h+=theirs.length?`<ul class="list">${theirs.map(gameRow).join('')}</ul>`:empty('No games waiting on your opponents.');
  if(gfilter==='ch'){
    h+=`<h3 class="sh">Sent to you</h3>`+(inc.length?inc.map(g=>`<div class="card ch-in"><div class="who">${av(g.created_by)}<span><b>${esc(pn(g.created_by))}</b><small>${g.settings.N||5} possessions · you're ${g.p1===me?'home':'away'} · ${day(new Date(g.created_at).getTime())}</small></span></div>
      <label class="mut" for="at-${g.id}">Your NFL team</label><select class="sel" id="at-${g.id}"><option value="random">Random</option><option value="">None</option>${TEAMS.slice().sort((x,y)=>x[2].localeCompare(y[2])).map(t=>`<option value="${t[0]}">${t[2]}</option>`).join('')}</select>
      <div class="two"><button class="bad" data-o="decline" data-v="${g.id}">Decline</button><button class="pri" data-o="accept" data-v="${g.id}">Accept</button></div></div>`).join(''):empty('No challenges waiting for your answer.'));
    h+=`<h3 class="sh">You sent</h3>`+(out.length?`<ul class="list">${out.map(g=>{const o=g.p0===me?g.p1:g.p0,s=lastSeen(o);return `<li><div class="lr">${av(o)}<span>${esc(pn(o))}<small>${g.settings.N||5} possessions · sent ${day(new Date(g.created_at).getTime())} · <i class="dot${s.on?' on':''}"></i>${s.on?'online now':s.txt.toLowerCase()}</small></span><button class="ghost sm" data-o="cancelCh" data-v="${g.id}">Cancel</button></div></li>`}).join('')}</ul>`:empty('No challenges out. Tap New challenge to send one.'))}
  if(gfilter==='done')h+=done.length?`<ul class="list">${done.slice(0,60).map(gameRow).join('')}</ul>`:empty('No finished games yet.');
  return h};
document.addEventListener('click',e=>{const b=e.target.closest('[data-n=gf]');if(!b)return;gfilter=b.dataset.v;render()},true);
// After sending a challenge, show it under Challenges.
const _send=sendChallenge;sendChallenge=async function(){gfilter='ch';return _send()};

/* ---------- one-time notifications prompt ----------
   iOS only shows its Allow prompt after a tap, so on first launch (after sign-in) the app asks with its own pop-up;
   "Turn on" then triggers the system prompt. Asked once per install, whatever the answer. */
function maybeAskPush(){
  if(!ses||ls.get('fdo.asked')||document.getElementById('pushask'))return;
  if(typeof Notification==='undefined'||!('serviceWorker' in navigator)||!('PushManager' in window))return; // iPhone in Safari: only once added to the Home Screen
  if(Notification.permission!=='default'){ls.set('fdo.asked',1);return}
  ovl.innerHTML=`<div class="ov" id="pushask"><div class="mod sheet" role="dialog" aria-labelledby="pah"><div class="bell">${svg('bell',30)}</div>
    <h3 id="pah">Get notified when it’s your turn</h3><p class="mut">We’ll let you know when a friend finishes their possession, challenges you, sends a friend request, or when your league moves on. Nothing else.</p>
    <button class="pri" data-n="pa-yes">Turn on notifications</button><button class="ghost" data-n="pa-no">Not now</button></div></div>`}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-n=pa-yes],[data-n=pa-no]');if(!b)return;ls.set('fdo.asked',1);ovl.innerHTML='';
  if(b.dataset.n==='pa-yes')await enablePush();else toast('You can turn them on any time from the Me tab')},true);
const _ll2=loadLobby;loadLobby=async function(){await _ll2();setTimeout(maybeAskPush,600)};

/* ---------- opening what a notification points at, with the latest state ---------- */
async function openFromUrl(u){try{const q=new URL(u,location.href).searchParams;
  if(q.get('game'))return openGame(q.get('game'));if(q.get('league'))return openLeague(q.get('league'));if(q.get('tab')==='friends')return goTab('friends');return goTab('lobby')}catch(e){}}
navigator.serviceWorker&&navigator.serviceWorker.addEventListener('message',e=>{if(e.data&&e.data.type==='open')openFromUrl(e.data.url)});
// Coming back to the app on a game: load its current state right away (newer copies only).
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&view==='game'&&G&&!busy&&!rolling)openGame(G.id)});

// While a roll is applied: no redraws. While the dice tray is out: show the game as it was before the roll.
const _render3=render;
render=function(){if(holdRender)return;if(rolling&&rolling.prev&&view==='game'){const real=S;S=rolling.prev;try{_render3()}finally{S=real}}else _render3()};

document.addEventListener('click',e=>{if(!e.target.closest('[data-n=snd]'))return;ls.set('dice.mute',!muted());if(!muted()){wake();setTimeout(()=>snd('first'),120)}toast(muted()?'Sound effects off':'Sound effects on');render()},true);
