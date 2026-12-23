/* ===================== Leagues =====================
   Create or join with a code. The commissioner starts the season (everyone plays everyone, once or twice),
   then the playoffs: seeds come from the standings, top seeds get byes when the field doesn't fill the bracket,
   and each next-round game is made as soon as both teams are known. */
let L=null,LM=[],LG=[],lform={};
async function rpc(fn,args){return api(`rpc/${fn}`,{method:'POST',body:JSON.stringify(args)})}
const teamSel=(id,v='random')=>`<select class="sel" id="${id}"><option value="random"${v==='random'?' selected':''}>Random</option><option value=""${v===''?' selected':''}>None</option>${TEAMS.slice().sort((x,y)=>x[2].localeCompare(y[2])).map(t=>`<option value="${t[0]}"${v===t[0]?' selected':''}>${t[2]}</option>`).join('')}</select>`;

/* ---------- playoff format ---------- */
// How many make the playoffs: 'all', 'half', 'none' or a number.
function qualifiers(fmt,n){if(fmt==='none'||n<2)return 0;const q=fmt==='all'?n:fmt==='half'?Math.ceil(n/2):Math.min(+fmt||0,n);return q>=2?q:0}
const pow2=q=>{let b=1;while(b<q)b*=2;return b};
const roundName=(r,R)=>{const left=R-r;return left===0?'Final':left===1?'Semifinals':left===2?'Quarterfinals':`Round of ${2**(left+1)}`};
function describe(fmt,n){const q=qualifiers(fmt,n);if(n<2)return 'Needs at least 2 players.';if(!q)return `No playoffs: the best record after the season wins the league.`;
  const B=pow2(q),byes=B-q,R=Math.log2(B);
  return `With ${n} players: ${q===n?'everyone makes':`the top ${q} make`} the playoffs, a ${R}-round bracket${byes?`, and ${byes>1?`the top ${byes} seeds get first-round byes`:'the top seed gets a first-round bye'}`:''}.`}

/* ---------- standings ---------- */
function standings(){const t={};for(const m of LM)t[m.user_id]={id:m.user_id,w:0,l:0,pf:0,pa:0,gp:0};
  for(const g of LG){if(g.status!=='over'||!g.state||(g.settings||{}).stage!=='season')continue;const s=g.state.score;
    const a=t[g.p0],b=t[g.p1];if(!a||!b)continue;a.gp++;b.gp++;a.pf+=s[0];a.pa+=s[1];b.pf+=s[1];b.pa+=s[0];if(s[0]>s[1]){a.w++;b.l++}else{b.w++;a.l++}}
  return Object.values(t).sort((x,y)=>y.w-x.w||(y.pf-y.pa)-(x.pf-x.pa)||y.pf-x.pf||pn(x.id).localeCompare(pn(y.id)))}
const seasonGames=()=>LG.filter(g=>(g.settings||{}).stage==='season');
const seasonDone=()=>{const s=seasonGames();return s.length>0&&s.every(g=>g.status==='over')};

/* ---------- bracket ---------- */
// Standard seeding order (1 v 8, 4 v 5, 2 v 7, 3 v 6, ...), so the top seeds meet as late as possible.
function seedOrder(B){let a=[1,2];while(a.length<B){const n=a.length*2;a=a.flatMap(s=>[s,n+1-s])}return a}
function bracket(){const seeds=(L.settings||{}).seeds||[];const q=seeds.length;if(q<2)return null;
  const B=pow2(q),R=Math.log2(B),order=seedOrder(B),rounds=[],need=[];
  let cur=[];for(let m=0;m<B/2;m++){const sa=order[2*m],sb=order[2*m+1];cur.push([sa<=q?{id:seeds[sa-1],seed:sa}:'bye',sb<=q?{id:seeds[sb-1],seed:sb}:'bye'])}
  let champ=null;
  for(let r=1;r<=R;r++){const next=[],row=[];
    cur.forEach(([a,b],m)=>{const slot=`p-${r}-${m}`,g=LG.find(x=>(x.settings||{}).slot===slot);let win;
      if(a==='bye'&&b==='bye')win='bye';else if(a==='bye')win=b;else if(b==='bye')win=a;
      else if(a&&b){if(g&&g.status==='over'&&g.state){const s=g.state.score,homeWon=s[1]>s[0];const home=a.seed<b.seed?a:b,away=home===a?b:a;win=homeWon?home:away}
        else if(!g)need.push({slot,r,home:a.seed<b.seed?a:b,away:a.seed<b.seed?b:a})}
      row.push({a,b,g,win,slot});next.push(win)});
    rounds.push(row);
    if(r===R){champ=next[0]&&next[0]!=='bye'?next[0]:null;break}
    cur=[];for(let m=0;m<next.length;m+=2)cur.push([next[m],next[m+1]])}
  return {rounds,need,champ,R}}

/* ---------- keeping the league moving (any member's phone can do it; each game is only made once) ---------- */
async function leagueAdvance(id){
  const l=(await api(`leagues?id=eq.${id}&select=*`))[0];if(!l)return;L=l;
  [LM,LG]=await Promise.all([api(`league_members?league_id=eq.${id}&select=*&order=joined_at`),api(`games?league_id=eq.${id}&select=*&order=created_at`)]);
  const st=L.settings||{},base={N:st.N||5,cust:st.cust||CU_DEF,nfl:Object.fromEntries(LM.map(m=>[m.user_id,m.team]))};
  if(L.status==='playoffs'){const br=bracket();if(!br)return;let made=false;
    for(const n of br.need){await rpc('fd_make_game',{l:id,a:n.away.id,b:n.home.id,s:{...base,slot:n.slot,stage:'playoff',round:n.r}});made=true}
    if(made){LG=await api(`games?league_id=eq.${id}&select=*&order=created_at`);nudgeLeague();pushTo({league_id:id,kind:'league_game'})}
    const b2=bracket();if(b2&&b2.champ&&L.owner===MY())await setLeague({status:'done',settings:{...L.settings,champion:b2.champ.id}});pushTo({league_id:id,kind:'league_champion'})}
  else if(L.status==='season'&&seasonDone()&&!qualifiers(st.playoffs,LM.length)&&L.owner===MY()){const top=standings()[0];if(top)await setLeague({status:'done',settings:{...L.settings,champion:top.id}});pushTo({league_id:id,kind:'league_champion'})}}
async function setLeague(patch){const r=await api(`leagues?id=eq.${L.id}`,{method:'PATCH',body:JSON.stringify(patch)});if(r&&r[0])L=r[0];nudgeLeague()}
const nudgeLeague=()=>L&&nudge(LM.map(m=>m.user_id),{what:'league',league:L.id});

/* ---------- actions ---------- */
async function openLeague(id){clearInterval(poll);navSeq++;G=null;S=null;view='league';
  try{if(!players.length)players=await api('profiles?select=id,username,display');await leagueAdvance(id)}catch(e){toast(e.message)}render()}
async function createLeague(){const v=id=>document.getElementById(id).value;const name=v('lname').trim();if(!name){toast('Give the league a name');return}
  let fmt=v('lpo');if(fmt==='custom')fmt=String(Math.max(2,+v('lpon')||2));
  const settings={N:+v('ln'),rr:+v('lrr'),playoffs:fmt,cust:[0,1,2].map(i=>v('lc'+i))};
  try{const l=await rpc('fd_create_league',{lname:name,lsettings:settings,lteam:v('lteam')});toast(`League created. Code: ${l.code}`);await openLeague(l.id)}catch(e){toast(e.message)}}
async function joinLeague(){const v=id=>document.getElementById(id).value;const code=v('jcode').trim();if(code.length<4){toast('Enter the league code');return}
  try{const l=await rpc('fd_join_league',{lcode:code,lteam:v('jteam')});toast(`You joined ${l.name}`);await openLeague(l.id);nudgeLeague();pushTo({league_id:l.id,kind:'league_join'})}catch(e){toast(e.message)}}
async function startSeason(){if(LM.length<2){toast('You need at least 2 players');return}
  try{await setLeague({status:'season'});const st=L.settings||{},rr=st.rr||1,base={N:st.N||5,cust:st.cust||CU_DEF,nfl:Object.fromEntries(LM.map(m=>[m.user_id,m.team]))};
    const ids=LM.map(m=>m.user_id);
    for(let k=0;k<rr;k++)for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
      const flip=(i+j+k)%2===1,home=flip?ids[i]:ids[j],away=flip?ids[j]:ids[i];
      await rpc('fd_make_game',{l:L.id,a:away,b:home,s:{...base,slot:`s-${k}-${i}-${j}`,stage:'season'}})}
    toast('Season started: every game is on the schedule');await openLeague(L.id);nudgeLeague();pushTo({league_id:L.id,kind:'league_season'})}catch(e){toast(e.message)}}
async function startPlayoffs(){const q=qualifiers((L.settings||{}).playoffs,LM.length);
  try{const seeds=standings().slice(0,q).map(t=>t.id);await setLeague({status:'playoffs',settings:{...L.settings,seeds}});pushTo({league_id:L.id,kind:'league_playoffs'});await leagueAdvance(L.id);toast('Playoffs are set');render()}catch(e){toast(e.message)}}
async function leaveLeague(){try{nudgeLeague();await api(`league_members?league_id=eq.${L.id}&user_id=eq.${MY()}`,{method:'DELETE'});toast('You left the league');loadLobby()}catch(e){toast(e.message)}}
async function deleteLeague(){if(!confirm(`Delete ${L.name} and all its games?`))return;try{await api(`games?league_id=eq.${L.id}`,{method:'DELETE'}).catch(()=>{});await api(`leagues?id=eq.${L.id}`,{method:'DELETE'});toast('League deleted');loadLobby()}catch(e){toast(e.message)}}

/* ---------- screens ---------- */
function leaguesBlock(){const me=MY();
  return `<h3>Leagues</h3>${leagues.length?`<ul class="gl">${leagues.map(l=>`<li><button data-l="open" data-v="${l.id}"><span>${esc(l.name)}</span><b>${{open:'Signing up',season:'Season',playoffs:'Playoffs',done:'Finished'}[l.status]}${l.owner===me?' · commissioner':''}</b></button></li>`).join('')}</ul>`:'<p class="mut">You\'re not in a league yet.</p>'}
  <div class="row"><button data-l="new">Create a league</button><button data-l="join">Join with a code</button></div>`}
function lnewV(){const cs=i=>`<select class="sel" id="lc${i}">${PRESET.map(([v,l])=>`<option value="${esc(v)}"${v===CU_DEF[i]?' selected':''}>${l}</option>`).join('')}</select>`;
  return `<section class="setup"><h3>Create a league</h3>
  <label for="lname">League name</label><input id="lname" maxlength="40" placeholder="Sunday League">
  <label for="ln">Possessions each, every game</label><select id="ln"><option value="5">5</option><option value="10">10</option></select>
  <label for="lrr">Regular season</label><select id="lrr"><option value="1">Play everyone once</option><option value="2">Play everyone twice (home and away)</option></select>
  <label for="lpo">Who makes the playoffs</label><select id="lpo"><option value="all">Everyone</option><option value="half" selected>Top half</option><option value="2">Top 2 (straight to the final)</option><option value="4">Top 4</option><option value="6">Top 6</option><option value="8">Top 8</option><option value="custom">A number I choose</option><option value="none">No playoffs: best record wins</option></select>
  <div id="lpow" hidden><label for="lpon">How many make it</label><input id="lpon" type="number" min="2" max="32" value="3" inputmode="numeric"></div>
  <p class="mut" id="lpod">${['2','4','6','8','10'].map(n=>describe('half',+n).replace(/^With \d+ players: /,`${n} players: `)).join('<br>')}</p>
  <label>The three custom squares, for every game</label><div class="cus">${[0,1,2].map(i=>`<div><span class="mut">White ${CUSTOM[i][0]+1} · Green ${CUSTOM[i][1]+1}</span>${cs(i)}</div>`).join('')}</div>
  <label for="lteam">Your NFL team</label>${teamSel('lteam')}
  <p class="mut">Seeds come from the standings (wins, then point differential, then points scored). If the playoff field doesn't fill a bracket, the top seeds get byes. The higher seed is home.</p>
  <div class="row"><button class="pri" data-l="create">Create league</button><button class="ghost" data-o="lobby">Back</button></div></section>`}
function ljoinV(){return `<section class="setup"><h3>Join a league</h3>
  <label for="jcode">League code</label><input id="jcode" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="ABC123" style="text-transform:uppercase;letter-spacing:.15em">
  <label for="jteam">Your NFL team</label>${teamSel('jteam')}
  <div class="row"><button class="pri" data-l="dojoin">Join</button><button class="ghost" data-o="lobby">Back</button></div></section>`}
function leagueV(){const me=MY(),st=L.settings||{},own=L.owner===me,n=LM.length,q=qualifiers(st.playoffs,n),tbl=standings();
  const fmtTxt={all:'everyone makes the playoffs',half:'top half make the playoffs',none:'no playoffs'}[st.playoffs]||`top ${st.playoffs} make the playoffs`;
  let h=`<section class="card"><div class="ch"><h2>${esc(L.name)}</h2><button class="ghost" data-l="refresh">Refresh</button></div>
  <p class="mut">${st.N||5} possessions a game · play everyone ${st.rr===2?'twice':'once'} · ${fmtTxt} · commissioner ${esc(pn(L.owner))}</p>`;
  if(L.status==='open')h+=`<div class="code"><span class="mut">Join code</span><b>${esc(L.code)}</b><button class="ghost" data-l="copy">Copy</button></div>
    <p>${n} player${n===1?'':'s'} signed up: ${LM.map(m=>`${logo(m.team)}${esc(pn(m.user_id))}`).join(', ')}</p><p class="mut">${describe(st.playoffs,n)}</p>
    <div class="row">${own?`<button class="pri" data-l="season" ${n<2?'disabled':''}>Start the season</button>`:'<p class="mut">Waiting for the commissioner to start the season.</p>'}${own?'':'<button class="ghost" data-l="leave">Leave league</button>'}</div>`;
  if(L.status==='done'&&st.champion)h+=`<div class="champ">🏆 <b>${esc(pn(st.champion))}</b> win the ${esc(L.name)}</div>`;
  h+='</section>';
  if(L.status!=='open'){
    // Standings
    h+=`<h3>Standings</h3><div class="scroll"><table class="lb lgt"><thead><tr><th>#</th><th>Player</th><th>W–L</th><th>PF</th><th>PA</th><th>Diff</th></tr></thead><tbody>${tbl.map((t,i)=>`<tr class="${q&&i<q?'in':''}"><td>${i+1}</td><td>${logo((LM.find(m=>m.user_id===t.id)||{}).team)}${esc(pn(t.id))}</td><td>${t.w}–${t.l}</td><td>${t.pf}</td><td>${t.pa}</td><td>${t.pf-t.pa>0?'+':''}${t.pf-t.pa}</td></tr>`).join('')}</tbody></table></div>
    ${q?`<p class="mut">Highlighted: in playoff position (top ${q}).</p>`:''}`;
    if(L.status==='season'){const sg=seasonGames(),left=sg.filter(g=>g.status!=='over').length;
      h+=`<p class="mut">Regular season: ${sg.length-left} of ${sg.length} games played.</p>`;
      if(own&&q&&left===0)h+=`<div class="row"><button class="pri" data-l="playoffs">Start the playoffs</button></div>`;
      else if(q&&left===0)h+=`<p class="mut">Season over. Waiting for the commissioner to start the playoffs.</p>`}
    const br=(L.status==='playoffs'||L.status==='done')&&bracket();if(br)h+=bracketV(br);
    // Your league games
    const mine=LG.filter(g=>g.p0===me||g.p1===me).sort((a,b)=>(a.status==='over')-(b.status==='over'));
    h+=`<h3>Your games</h3>${mine.length?`<ul class="gl">${mine.map(g=>gameRow(g).replace('<span>',`<span>${(g.settings||{}).stage==='playoff'?roundName((g.settings||{}).round,br?br.R:1)+' · ':''}`)).join('')}</ul>`:'<p class="mut">None.</p>'}`;
    const res=LG.filter(g=>g.status==='over'&&g.state&&g.p0!==me&&g.p1!==me);
    if(res.length)h+=`<h3>Other results</h3><ul class="gl">${res.map(g=>`<li><button data-o="open" data-v="${g.id}"><span>${esc(pn(g.p0))} ${g.state.score[0]} – ${g.state.score[1]} ${esc(pn(g.p1))}</span><b>Box score</b></button></li>`).join('')}</ul>`}
  if(own)h+=`<div class="row"><button class="ghost bad" data-l="delete">Delete league</button></div>`;
  return h}
function bracketV(br){const cell=(p,win,g,side)=>{if(p==='bye')return `<div class="bp bye">Bye</div>`;if(!p)return `<div class="bp tbd">To be decided</div>`;
    const sc=g&&g.state?g.state.score[g.p1===p.id?1:0]:'';return `<div class="bp${win&&win!=='bye'&&win.id===p.id?' won':''}"><span class="sd">${p.seed}</span>${esc(pn(p.id))}<b>${sc}</b></div>`};
  return `<h3>Playoff bracket</h3>${br.R>1?'<p class="mut swipe">Swipe sideways for later rounds →</p>':''}<div class="bracket">${br.rounds.map((row,r)=>`<div class="bround"><h4>${roundName(r+1,br.R)}</h4>${row.map(m=>`<div class="bm${m.g?' has':''}"${m.g?` data-o="open" data-v="${m.g.id}"`:''}>${cell(m.a,m.win,m.g)}${cell(m.b,m.win,m.g)}${m.g&&m.g.status!=='over'?`<small>${m.g.state?'In progress':'Ready to kick off'}</small>`:''}</div>`).join('')}</div>`).join('')}
    <div class="bround champcol"><h4>Champion</h4><div class="bm"><div class="bp${br.champ?' won':' tbd'}">${br.champ?'🏆 '+esc(pn(br.champ.id)):'To be decided'}</div></div></div></div>`}

/* ---------- wiring into the app ---------- */
const _render=render;
render=function(){if(ses&&(view==='league'&&L||view==='lnew'||view==='ljoin')){tab='online';nav([['lobby','Games',false],['local','Local']]);
    app.innerHTML=view==='league'?leagueV():view==='lnew'?lnewV():ljoinV();wxPaint();return}
  _render()};
document.addEventListener('click',e=>{const b=e.target.closest('[data-l]');if(!b||b.disabled)return;const a=b.dataset.l,v=b.dataset.v;
  if(a==='open')return openLeague(v);if(a==='new'){view='lnew';return render()}if(a==='join'){view='ljoin';return render()}
  if(a==='create')return createLeague();if(a==='dojoin')return joinLeague();if(a==='refresh')return openLeague(L.id);
  if(a==='season')return startSeason();if(a==='playoffs')return startPlayoffs();if(a==='leave')return leaveLeague();if(a==='delete')return deleteLeague();
  if(a==='copy'){navigator.clipboard?.writeText(L.code).then(()=>toast('Code copied'),()=>toast(L.code))}});
document.addEventListener('change',e=>{if(e.target.id==='lpo'){const c=e.target.value==='custom';document.getElementById('lpow').hidden=!c;upd()}});
document.addEventListener('input',e=>{if(e.target.id==='lpon')upd()});
// Show what the chosen playoff format means for a few league sizes.
function upd(){const s=document.getElementById('lpo'),d=document.getElementById('lpod');if(!s||!d)return;let f=s.value;if(f==='custom')f=String(Math.max(2,+document.getElementById('lpon').value||2));
  d.innerHTML=[2,4,6,8,10].map(n=>describe(f,n).replace(/^With \d+ players: /,`${n} players: `)).join('<br>')}
// From a league game, "Games" goes back to the lobby; the league is one tap away there.
