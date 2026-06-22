(() => {
  const { api, formatClock, secondsRemaining, teamById, playerById, currentPick, escapeHtml } = DraftApp;
  const $ = id => document.getElementById(id);
  let snapshot = null;
  let loggedTeamId = Number(sessionStorage.getItem("draft-team-id")) || null;
  let accessCode = sessionStorage.getItem("draft-team-code") || "";

  function showMessage(text,type="success") { const el=$("message"); el.textContent=text; el.className=`notice ${type}`; clearTimeout(showMessage.timeout); showMessage.timeout=setTimeout(()=>el.classList.add("hidden"),4500); }
  function initials(name){return String(name||"?").split(/\s+/).map(p=>p[0]).join("").slice(0,3).toUpperCase();}

  async function refresh(){
    try{ snapshot=await api.getSnapshot(); render(); }
    catch(error){ showMessage(error.message||String(error),"error"); }
  }

  function render(){
    if(!snapshot)return;
    $("teamSelect").innerHTML=snapshot.teams.map(t=>`<option value="${t.id}">${escapeHtml(t.name)}</option>`).join("");
    if(loggedTeamId && snapshot.teams.some(t=>Number(t.id)===Number(loggedTeamId))){ $("loginCard").classList.add("hidden"); $("room").classList.remove("hidden"); renderRoom(); }
    else { $("loginCard").classList.remove("hidden"); $("room").classList.add("hidden"); }
  }

  function renderRoom(){
    const team=teamById(snapshot,loggedTeamId); const pick=currentPick(snapshot); const currentTeam=pick?teamById(snapshot,pick.team_id):null; const isOnClock=Boolean(pick && Number(pick.team_id)===Number(loggedTeamId) && !pick.player_id && snapshot.settings.status==="live");
    $("teamTitle").textContent=team.name;
    $("teamLogo").innerHTML=team.logo_url?`<img src="${escapeHtml(team.logo_url)}" alt="" style="width:100%;height:100%;object-fit:contain;border-radius:24px">`:escapeHtml(team.abbreviation||initials(team.name));
    $("clockStatus").textContent=isOnClock?"YOU ARE ON THE CLOCK":snapshot.settings.status==="paused"?"DRAFT PAUSED":snapshot.settings.status==="complete"?"DRAFT COMPLETE":`${currentTeam?.name||"No team"} is on the clock`;
    $("pickMessage").textContent=pick?`Round ${pick.round_number}, Pick ${pick.pick_number}`:"The commissioner has not generated an order yet.";

    const q=$("playerSearch").value.trim().toLowerCase(); const available=snapshot.players.filter(p=>!p.drafted).filter(p=>`${p.name} ${p.position} ${p.school}`.toLowerCase().includes(q));
    $("playerGrid").innerHTML=available.length?available.map(p=>`<article class="player-card"><div><h3>${escapeHtml(p.name)}</h3><div class="player-meta">${escapeHtml([p.position,p.school,p.height,p.weight?`${p.weight} lbs`:""].filter(Boolean).join(" • "))}</div></div><button class="btn ${isOnClock?"success":"secondary"}" data-pick-player="${p.id}" ${isOnClock?"":"disabled"}>${isOnClock?"Select player":"Waiting for your turn"}</button></article>`).join(""):`<div class="notice">No available players match your search.</div>`;
    document.querySelectorAll("[data-pick-player]").forEach(btn=>btn.onclick=()=>submitPick(Number(btn.dataset.pickPlayer)));

    $("draftBoard").innerHTML=snapshot.picks.length?snapshot.picks.map(p=>{const t=teamById(snapshot,p.team_id);const pl=p.player_id?playerById(snapshot,p.player_id):null;const cls=Number(p.pick_number)===Number(snapshot.settings.current_pick_number)&&!p.player_id?"current":p.player_id?"selected":"";return `<tr class="${cls}"><td>#${p.pick_number}</td><td>${p.round_number}</td><td>${escapeHtml(t?.name||"Unknown")}</td><td>${escapeHtml(pl?.name||"—")}</td></tr>`;}).join(""):`<tr><td colspan="4">No draft order yet.</td></tr>`;
    updateTimer();
  }

  async function submitPick(playerId){
    const player=playerById(snapshot,playerId); if(!player)return;
    if(!confirm(`Draft ${player.name}?`))return;
    try{ await api.teamMakePick(loggedTeamId,accessCode,playerId); showMessage(`${player.name} selected.`); await refresh(); }
    catch(error){ showMessage(error.message||String(error),"error"); }
  }

  function updateTimer(){ if(snapshot) $("teamTimer").textContent=formatClock(secondsRemaining(snapshot.settings)); }

  $("modeNotice").textContent=api.configured?"Live mode is connected to Supabase.":"Local demo mode is active. Demo team codes: LAKERS, SPURS, or BULLS.";
  $("enterRoom").onclick=async()=>{
    const teamId=Number($("teamSelect").value); const code=$("accessCode").value.trim();
    try{ if(!teamId||!code)throw new Error("Select a team and enter its access code."); const valid=await api.validateTeamCode(teamId,code); if(!valid)throw new Error("Incorrect team access code."); loggedTeamId=teamId; accessCode=code; sessionStorage.setItem("draft-team-id",String(teamId)); sessionStorage.setItem("draft-team-code",code); showMessage("Team access confirmed."); render(); }
    catch(error){ showMessage(error.message||String(error),"error"); }
  };
  $("leaveRoom").onclick=()=>{ loggedTeamId=null;accessCode="";sessionStorage.removeItem("draft-team-id");sessionStorage.removeItem("draft-team-code");render(); };
  $("playerSearch").oninput=()=>snapshot&&renderRoom();

  api.subscribe(refresh); setInterval(updateTimer,500); refresh();
})();
