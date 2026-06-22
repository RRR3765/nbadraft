(() => {
  const { api, formatClock, secondsRemaining, teamById, playerById, currentPick } = DraftApp;
  const $=id=>document.getElementById(id);
  let snapshot=null; let lastAnnouncedPickId=Number(sessionStorage.getItem("last-announced-pick"))||0; let announceTimer=null;

  async function refresh(){ try{ const next=await api.getSnapshot(); const newest=[...next.picks].filter(p=>p.player_id&&p.selected_at).sort((a,b)=>new Date(b.selected_at)-new Date(a.selected_at))[0]; snapshot=next; render(); if(newest && Number(newest.id)!==lastAnnouncedPickId){ lastAnnouncedPickId=Number(newest.id); sessionStorage.setItem("last-announced-pick",String(lastAnnouncedPickId)); showAnnouncement(newest); } }catch(error){ console.error(error); } }

  function render(){
    if(!snapshot)return; const pick=currentPick(snapshot); const team=pick?teamById(snapshot,pick.team_id):null;
    $("draftTitle").textContent=snapshot.settings.draft_name||"LIVE BASKETBALL DRAFT";
    $("pickLabel").textContent=pick?`ROUND ${pick.round_number} • PICK ${pick.pick_number}`:snapshot.settings.status==="complete"?"DRAFT COMPLETE":"WAITING TO START";
    $("statusKicker").textContent=snapshot.settings.status==="paused"?"DRAFT PAUSED":snapshot.settings.status==="complete"?"DRAFT COMPLETE":"ON THE CLOCK";
    $("teamName").textContent=team?.name||"WAITING"; $("teamAbbr").textContent=team?.abbreviation||"";
    const selected=[...snapshot.picks].filter(p=>p.player_id).sort((a,b)=>Number(b.pick_number)-Number(a.pick_number)); const prev=selected[0];
    if(prev){const pt=teamById(snapshot,prev.team_id);const pp=playerById(snapshot,prev.player_id);$("previousPick").textContent=`${pt?.name||"Team"} selected ${pp?.name||"Player"}`;} else $("previousPick").textContent="No selection yet";
    const next=snapshot.picks.find(p=>!p.player_id&&Number(p.pick_number)>Number(snapshot.settings.current_pick_number)); const nt=next?teamById(snapshot,next.team_id):null; $("nextTeam").textContent=nt?.name||(snapshot.settings.status==="complete"?"Draft complete":"Waiting for draft order");
    updateTimer();
  }

  function updateTimer(){ if(snapshot) $("displayTimer").textContent=formatClock(secondsRemaining(snapshot.settings)); }
  function showAnnouncement(pick){const team=teamById(snapshot,pick.team_id);const player=playerById(snapshot,pick.player_id);if(!team||!player)return;$("announcementSmall").textContent=`WITH PICK ${pick.pick_number}, ${team.name.toUpperCase()} SELECT`;$("announcementPlayer").textContent=player.name;$("announcementTeam").textContent=[player.position,player.school,player.height].filter(Boolean).join(" • ");$("announcement").classList.remove("hidden");clearTimeout(announceTimer);announceTimer=setTimeout(()=>$("announcement").classList.add("hidden"),5000);}

  api.subscribe(refresh);setInterval(updateTimer,500);refresh();
})();
