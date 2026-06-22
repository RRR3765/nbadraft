(() => {
  const { api, formatClock, secondsRemaining, teamById, playerById, currentPick, escapeHtml } = DraftApp;
  let snapshot = null;
  let timerInterval = null;

  const $ = id => document.getElementById(id);
  const password = () => $("adminPassword").value.trim();

  function showMessage(text, type = "success") {
    const el = $("message");
    el.textContent = text;
    el.className = `notice ${type}`;
    clearTimeout(showMessage.timeout);
    showMessage.timeout = setTimeout(() => el.classList.add("hidden"), 4500);
  }

  function requirePassword() {
    const value = password();
    if (!value) throw new Error("Enter the commissioner password first.");
    return value;
  }

  async function run(action, successText) {
    try {
      await action();
      if (successText) showMessage(successText);
      await refresh();
    } catch (error) {
      showMessage(error.message || String(error), "error");
    }
  }

  async function refresh() {
    try {
      snapshot = await api.getSnapshot();
      render();
    } catch (error) {
      showMessage(error.message || String(error), "error");
    }
  }

  function initials(name) { return String(name || "?").split(/\s+/).map(p=>p[0]).join("").slice(0,3).toUpperCase(); }

  function render() {
    if (!snapshot) return;
    const pick = currentPick(snapshot);
    const team = pick ? teamById(snapshot, pick.team_id) : null;
    $("timerSeconds").value = snapshot.settings.timer_duration || 120;
    $("statusStrip").innerHTML = `
      <div class="stat"><span>Draft status</span><strong>${escapeHtml(snapshot.settings.status)}</strong></div>
      <div class="stat"><span>Current pick</span><strong>${pick ? `#${pick.pick_number} • Round ${pick.round_number}` : "Not set"}</strong></div>
      <div class="stat"><span>On the clock</span><strong>${team ? escapeHtml(team.name) : "—"}</strong></div>
      <div class="stat"><span>Time</span><strong id="liveTimer" class="timer">${formatClock(secondsRemaining(snapshot.settings))}</strong></div>`;

    const teams = [...snapshot.teams].sort((a,b)=>a.display_order-b.display_order);
    $("teamList").innerHTML = teams.length ? teams.map((t,i)=>`
      <div class="list-item">
        <div class="list-main">
          ${t.logo_url ? `<img class="avatar" src="${escapeHtml(t.logo_url)}" alt="">` : `<div class="avatar">${escapeHtml(t.abbreviation || initials(t.name))}</div>`}
          <div><strong>${i+1}. ${escapeHtml(t.name)}</strong><small>${escapeHtml(t.abbreviation)}</small></div>
        </div>
        <div class="item-actions">
          <button class="btn small secondary" data-team-move="up" data-id="${t.id}" ${i===0?"disabled":""}>↑</button>
          <button class="btn small secondary" data-team-move="down" data-id="${t.id}" ${i===teams.length-1?"disabled":""}>↓</button>
          <button class="btn small danger" data-team-delete data-id="${t.id}">Delete</button>
        </div>
      </div>`).join("") : `<div class="notice">No teams added yet.</div>`;

    $("playerList").innerHTML = snapshot.players.length ? snapshot.players.map(p=>`
      <div class="list-item">
        <div class="list-main">
          ${p.photo_url ? `<img class="avatar" src="${escapeHtml(p.photo_url)}" alt="">` : `<div class="avatar">${escapeHtml(p.position || "P")}</div>`}
          <div><strong>${escapeHtml(p.name)}</strong><small>${escapeHtml([p.position,p.school,p.height].filter(Boolean).join(" • "))}${p.drafted ? " • DRAFTED" : ""}</small></div>
        </div>
        <div class="item-actions"><button class="btn small danger" data-player-delete data-id="${p.id}" ${p.drafted?"disabled":""}>Delete</button></div>
      </div>`).join("") : `<div class="notice">No players added yet.</div>`;

    const available = snapshot.players.filter(p=>!p.drafted);
    $("adminPlayerSelect").innerHTML = available.length ? available.map(p=>`<option value="${p.id}">${escapeHtml(p.name)} — ${escapeHtml(p.position || "")}</option>`).join("") : `<option value="">No available players</option>`;

    $("draftBoard").innerHTML = snapshot.picks.length ? snapshot.picks.map(p=>{
      const t=teamById(snapshot,p.team_id); const pl=p.player_id?playerById(snapshot,p.player_id):null;
      const cls = Number(p.pick_number)===Number(snapshot.settings.current_pick_number) && !p.player_id ? "current" : p.player_id ? "selected" : "";
      return `<tr class="${cls}"><td>#${p.pick_number}</td><td>${p.round_number}</td><td>${escapeHtml(t?.name || "Unknown")}</td><td>${escapeHtml(pl?.name || "—")}</td><td>${escapeHtml(p.status || "pending")}</td></tr>`;
    }).join("") : `<tr><td colspan="5">Generate a draft order to begin.</td></tr>`;

    bindDynamicButtons();
    updateTimer();
  }

  function bindDynamicButtons() {
    document.querySelectorAll("[data-team-move]").forEach(btn=>btn.onclick=()=>run(()=>api.moveTeam(requirePassword(),Number(btn.dataset.id),btn.dataset.teamMove),"Team order updated."));
    document.querySelectorAll("[data-team-delete]").forEach(btn=>btn.onclick=()=>{ if(confirm("Delete this team and its draft-order entries?")) run(()=>api.deleteTeam(requirePassword(),Number(btn.dataset.id)),"Team deleted."); });
    document.querySelectorAll("[data-player-delete]").forEach(btn=>btn.onclick=()=>{ if(confirm("Delete this player?")) run(()=>api.deletePlayer(requirePassword(),Number(btn.dataset.id)),"Player deleted."); });
  }

  function updateTimer() {
    const el=$("liveTimer"); if(el && snapshot) el.textContent=formatClock(secondsRemaining(snapshot.settings));
  }

  $("modeNotice").textContent = api.configured
    ? "Live mode is connected to Supabase. Changes can sync across devices."
    : `Local demo mode is active. Open all three pages in the same browser. Demo commissioner password: ${api.demoAdminPassword}`;

  $("adminPassword").value = sessionStorage.getItem("draft-admin-password") || "";
  $("savePassword").onclick = () => { sessionStorage.setItem("draft-admin-password", password()); showMessage("Password saved for this browser tab."); };

  $("addTeam").onclick = () => run(async()=>{
    const team={name:$("teamName").value.trim(),abbreviation:$("teamAbbr").value.trim().toUpperCase(),logo_url:$("teamLogo").value.trim(),access_code:$("teamCode").value.trim()};
    if(!team.name||!team.abbreviation||!team.access_code) throw new Error("Team name, abbreviation, and access code are required.");
    await api.addTeam(requirePassword(),team); ["teamName","teamAbbr","teamLogo","teamCode"].forEach(id=>$(id).value="");
  },"Team added.");

  $("addPlayer").onclick = () => run(async()=>{
    const player={name:$("playerName").value.trim(),position:$("playerPosition").value.trim(),school:$("playerSchool").value.trim(),height:$("playerHeight").value.trim(),weight:$("playerWeight").value.trim(),photo_url:$("playerPhoto").value.trim()};
    if(!player.name) throw new Error("Player name is required."); await api.addPlayer(requirePassword(),player); ["playerName","playerPosition","playerSchool","playerHeight","playerWeight","playerPhoto"].forEach(id=>$(id).value="");
  },"Player added.");

  $("generateOrder").onclick=()=>{ if(confirm("This will replace the current order and reset all selections. Continue?")) run(()=>api.generateOrder(requirePassword(),Number($("roundCount").value),$("snakeDraft").value==="true"),"Draft order generated."); };
  $("clearOrder").onclick=()=>{ if(confirm("Clear the entire draft order?")) run(()=>api.clearOrder(requirePassword()),"Draft order cleared."); };
  $("setTimer").onclick=()=>run(()=>api.setTimerDuration(requirePassword(),Number($("timerSeconds").value)),"Timer saved.");
  $("startDraft").onclick=()=>run(()=>api.startDraft(requirePassword()),"Draft started.");
  $("pauseDraft").onclick=()=>run(()=>api.pauseDraft(requirePassword()),"Draft paused.");
  $("resumeDraft").onclick=()=>run(()=>api.resumeDraft(requirePassword()),"Draft resumed.");
  $("resetTimer").onclick=()=>run(()=>api.resetTimer(requirePassword()),"Timer reset.");
  $("makePick").onclick=()=>run(()=>{ const id=Number($("adminPlayerSelect").value); if(!id) throw new Error("Choose an available player."); return api.makeAdminPick(requirePassword(),id); },"Pick submitted.");
  $("undoPick").onclick=()=>{ if(confirm("Undo the most recent selection?")) run(()=>api.undoLastPick(requirePassword()),"Last pick undone."); };
  $("resetDraft").onclick=()=>{ if(confirm("Reset every selection but keep teams, players, and order?")) run(()=>api.resetDraft(requirePassword()),"Draft selections reset."); };

  api.subscribe(refresh);
  timerInterval=setInterval(updateTimer,500);
  refresh();
})();
