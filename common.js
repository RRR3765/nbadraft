(() => {
  const config = window.APP_CONFIG || {};
  const configured = Boolean(
    config.SUPABASE_URL &&
    config.SUPABASE_ANON_KEY &&
    !config.SUPABASE_URL.includes("YOUR_") &&
    !config.SUPABASE_ANON_KEY.includes("YOUR_")
  );

  const client = configured
    ? window.supabase.createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY)
    : null;

  const DEMO_KEY = "live-draft-demo-v1";
  const DEMO_ADMIN_PASSWORD = "commissioner";

  function nowIso() { return new Date().toISOString(); }
  function addSecondsIso(seconds) { return new Date(Date.now() + Number(seconds) * 1000).toISOString(); }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function randomId(items) { return Math.max(0, ...items.map(i => Number(i.id) || 0)) + 1; }

  function defaultDemoData() {
    return {
      settings: {
        id: 1,
        draft_name: "2026 Basketball Draft",
        status: "setup",
        current_pick_number: 1,
        timer_duration: 120,
        timer_end_at: null,
        timer_paused_remaining: null,
        updated_at: nowIso()
      },
      teams: [
        { id: 1, name: "Los Angeles Lakers", abbreviation: "LAL", logo_url: "", display_order: 1, demo_code: "LAKERS" },
        { id: 2, name: "San Antonio Spurs", abbreviation: "SAS", logo_url: "", display_order: 2, demo_code: "SPURS" },
        { id: 3, name: "Chicago Bulls", abbreviation: "CHI", logo_url: "", display_order: 3, demo_code: "BULLS" }
      ],
      players: [
        { id: 1, name: "Jordan Hayes", position: "G", school: "North City", height: "6'4\"", weight: "195", photo_url: "", drafted: false },
        { id: 2, name: "Malik Carter", position: "F", school: "Central State", height: "6'8\"", weight: "220", photo_url: "", drafted: false },
        { id: 3, name: "Ethan Brooks", position: "C", school: "Westlake", height: "7'0\"", weight: "242", photo_url: "", drafted: false },
        { id: 4, name: "Andre Lewis", position: "G", school: "Metro University", height: "6'2\"", weight: "188", photo_url: "", drafted: false },
        { id: 5, name: "Caleb Reed", position: "F", school: "Lakeview", height: "6'7\"", weight: "214", photo_url: "", drafted: false },
        { id: 6, name: "Noah Bennett", position: "G/F", school: "Pine State", height: "6'6\"", weight: "205", photo_url: "", drafted: false }
      ],
      picks: []
    };
  }

  function getDemo() {
    const current = localStorage.getItem(DEMO_KEY);
    if (!current) {
      const initial = defaultDemoData();
      localStorage.setItem(DEMO_KEY, JSON.stringify(initial));
      return initial;
    }
    try { return JSON.parse(current); }
    catch {
      const initial = defaultDemoData();
      localStorage.setItem(DEMO_KEY, JSON.stringify(initial));
      return initial;
    }
  }

  function saveDemo(data) {
    data.settings.updated_at = nowIso();
    localStorage.setItem(DEMO_KEY, JSON.stringify(data));
    window.dispatchEvent(new CustomEvent("draft-demo-change"));
  }

  function requireDemoAdmin(password) {
    if (password !== DEMO_ADMIN_PASSWORD) throw new Error("Incorrect commissioner password.");
  }

  function demoCurrentPick(data) {
    return data.picks.find(p => Number(p.pick_number) === Number(data.settings.current_pick_number)) || null;
  }

  function demoAdvance(data) {
    const next = data.picks.find(p => Number(p.pick_number) > Number(data.settings.current_pick_number) && !p.player_id);
    if (next) {
      data.settings.current_pick_number = Number(next.pick_number);
      data.settings.status = "live";
      data.settings.timer_paused_remaining = null;
      data.settings.timer_end_at = addSecondsIso(data.settings.timer_duration);
    } else {
      data.settings.status = "complete";
      data.settings.timer_end_at = null;
      data.settings.timer_paused_remaining = null;
    }
  }

  function demoMakePick(data, playerId, expectedTeamId = null) {
    const pick = demoCurrentPick(data);
    if (!pick) throw new Error("There is no current pick.");
    if (pick.player_id) throw new Error("This pick is already complete.");
    if (expectedTeamId && Number(pick.team_id) !== Number(expectedTeamId)) throw new Error("This team is not on the clock.");
    const player = data.players.find(p => Number(p.id) === Number(playerId));
    if (!player || player.drafted) throw new Error("That player is no longer available.");
    player.drafted = true;
    pick.player_id = Number(playerId);
    pick.status = "selected";
    pick.selected_at = nowIso();
    demoAdvance(data);
  }

  async function getSnapshot() {
    if (!configured) return clone(getDemo());
    const [settingsResult, teamsResult, playersResult, picksResult] = await Promise.all([
      client.from("draft_settings").select("*").eq("id", 1).single(),
      client.from("teams").select("*").order("display_order"),
      client.from("players").select("*").order("name"),
      client.from("picks").select("*").order("pick_number")
    ]);
    for (const result of [settingsResult, teamsResult, playersResult, picksResult]) {
      if (result.error) throw result.error;
    }
    return {
      settings: settingsResult.data,
      teams: teamsResult.data || [],
      players: playersResult.data || [],
      picks: picksResult.data || []
    };
  }

  async function rpc(name, args) {
    const result = await client.rpc(name, args);
    if (result.error) throw result.error;
    return result.data;
  }

  const api = {
    configured,
    modeLabel: configured ? "Supabase live mode" : "Local demo mode",
    demoAdminPassword: DEMO_ADMIN_PASSWORD,
    getSnapshot,

    async addTeam(password, team) {
      if (configured) return rpc("admin_add_team", { p_password: password, p_name: team.name, p_abbreviation: team.abbreviation, p_logo_url: team.logo_url || "", p_access_code: team.access_code });
      requireDemoAdmin(password); const data = getDemo();
      const id = randomId(data.teams); data.teams.push({ id, name: team.name, abbreviation: team.abbreviation, logo_url: team.logo_url || "", display_order: data.teams.length + 1, demo_code: team.access_code }); saveDemo(data); return id;
    },

    async moveTeam(password, teamId, direction) {
      if (configured) return rpc("admin_move_team", { p_password: password, p_team_id: teamId, p_direction: direction });
      requireDemoAdmin(password); const data = getDemo();
      data.teams.sort((a,b)=>a.display_order-b.display_order); const i = data.teams.findIndex(t=>Number(t.id)===Number(teamId)); const j = direction === "up" ? i-1 : i+1;
      if (i >= 0 && j >= 0 && j < data.teams.length) [data.teams[i], data.teams[j]] = [data.teams[j], data.teams[i]];
      data.teams.forEach((t,idx)=>t.display_order=idx+1); saveDemo(data);
    },

    async deleteTeam(password, teamId) {
      if (configured) return rpc("admin_delete_team", { p_password: password, p_team_id: teamId });
      requireDemoAdmin(password); const data = getDemo(); data.teams = data.teams.filter(t=>Number(t.id)!==Number(teamId)); data.picks = data.picks.filter(p=>Number(p.team_id)!==Number(teamId)); data.teams.forEach((t,i)=>t.display_order=i+1); saveDemo(data);
    },

    async addPlayer(password, player) {
      if (configured) return rpc("admin_add_player", { p_password: password, p_name: player.name, p_position: player.position || "", p_school: player.school || "", p_height: player.height || "", p_weight: player.weight || "", p_photo_url: player.photo_url || "" });
      requireDemoAdmin(password); const data = getDemo(); const id = randomId(data.players); data.players.push({ id, ...player, drafted: false }); saveDemo(data); return id;
    },

    async deletePlayer(password, playerId) {
      if (configured) return rpc("admin_delete_player", { p_password: password, p_player_id: playerId });
      requireDemoAdmin(password); const data = getDemo(); const player = data.players.find(p=>Number(p.id)===Number(playerId)); if (player?.drafted) throw new Error("Undo the pick before deleting this player."); data.players = data.players.filter(p=>Number(p.id)!==Number(playerId)); saveDemo(data);
    },

    async generateOrder(password, rounds, snake) {
      if (configured) return rpc("admin_generate_order", { p_password: password, p_rounds: rounds, p_snake: snake });
      requireDemoAdmin(password); const data = getDemo(); data.picks = []; let pickNumber = 1; const ordered = [...data.teams].sort((a,b)=>a.display_order-b.display_order);
      for (let round=1; round<=Number(rounds); round++) {
        const roundTeams = snake && round % 2 === 0 ? [...ordered].reverse() : ordered;
        for (const team of roundTeams) data.picks.push({ id: randomId(data.picks), round_number: round, pick_number: pickNumber++, team_id: team.id, player_id: null, status: "pending", selected_at: null });
      }
      data.players.forEach(p=>p.drafted=false); data.settings.current_pick_number = 1; data.settings.status = "setup"; data.settings.timer_end_at = null; data.settings.timer_paused_remaining = null; saveDemo(data);
    },

    async clearOrder(password) {
      if (configured) return rpc("admin_clear_order", { p_password: password });
      requireDemoAdmin(password); const data = getDemo(); data.picks=[]; data.players.forEach(p=>p.drafted=false); data.settings.current_pick_number=1; data.settings.status="setup"; data.settings.timer_end_at=null; saveDemo(data);
    },

    async setTimerDuration(password, seconds) {
      if (configured) return rpc("admin_set_timer_duration", { p_password: password, p_seconds: seconds });
      requireDemoAdmin(password); const data=getDemo(); data.settings.timer_duration=Number(seconds); if(data.settings.status==="paused") data.settings.timer_paused_remaining=Number(seconds); saveDemo(data);
    },

    async startDraft(password) {
      if (configured) return rpc("admin_start_draft", { p_password: password });
      requireDemoAdmin(password); const data=getDemo(); if(!data.picks.length) throw new Error("Generate the draft order first."); const first=data.picks.find(p=>!p.player_id); if(!first) throw new Error("All picks are complete."); data.settings.current_pick_number=first.pick_number; data.settings.status="live"; data.settings.timer_end_at=addSecondsIso(data.settings.timer_duration); data.settings.timer_paused_remaining=null; saveDemo(data);
    },

    async pauseDraft(password) {
      if (configured) return rpc("admin_pause_draft", { p_password: password });
      requireDemoAdmin(password); const data=getDemo(); const remaining=data.settings.timer_end_at ? Math.max(0, Math.ceil((new Date(data.settings.timer_end_at)-Date.now())/1000)) : data.settings.timer_duration; data.settings.status="paused"; data.settings.timer_paused_remaining=remaining; data.settings.timer_end_at=null; saveDemo(data);
    },

    async resumeDraft(password) {
      if (configured) return rpc("admin_resume_draft", { p_password: password });
      requireDemoAdmin(password); const data=getDemo(); const remaining=data.settings.timer_paused_remaining ?? data.settings.timer_duration; data.settings.status="live"; data.settings.timer_end_at=addSecondsIso(remaining); data.settings.timer_paused_remaining=null; saveDemo(data);
    },

    async resetTimer(password) {
      if (configured) return rpc("admin_reset_timer", { p_password: password });
      requireDemoAdmin(password); const data=getDemo(); if(data.settings.status==="live") data.settings.timer_end_at=addSecondsIso(data.settings.timer_duration); else data.settings.timer_paused_remaining=data.settings.timer_duration; saveDemo(data);
    },

    async makeAdminPick(password, playerId) {
      if (configured) return rpc("admin_make_pick", { p_password: password, p_player_id: playerId });
      requireDemoAdmin(password); const data=getDemo(); demoMakePick(data, playerId); saveDemo(data);
    },

    async undoLastPick(password) {
      if (configured) return rpc("admin_undo_last_pick", { p_password: password });
      requireDemoAdmin(password); const data=getDemo(); const selected=[...data.picks].filter(p=>p.player_id).sort((a,b)=>new Date(b.selected_at)-new Date(a.selected_at))[0]; if(!selected) throw new Error("There is no pick to undo."); const player=data.players.find(p=>Number(p.id)===Number(selected.player_id)); if(player) player.drafted=false; selected.player_id=null; selected.status="pending"; selected.selected_at=null; data.settings.current_pick_number=selected.pick_number; data.settings.status="paused"; data.settings.timer_end_at=null; data.settings.timer_paused_remaining=data.settings.timer_duration; saveDemo(data);
    },

    async resetDraft(password) {
      if (configured) return rpc("admin_reset_draft", { p_password: password });
      requireDemoAdmin(password); const data=getDemo(); data.players.forEach(p=>p.drafted=false); data.picks.forEach(p=>{p.player_id=null;p.status="pending";p.selected_at=null;}); data.settings.current_pick_number=data.picks[0]?.pick_number || 1; data.settings.status="setup"; data.settings.timer_end_at=null; data.settings.timer_paused_remaining=null; saveDemo(data);
    },

    async teamMakePick(teamId, accessCode, playerId) {
      if (configured) return rpc("team_make_pick", { p_team_id: teamId, p_access_code: accessCode, p_player_id: playerId });
      const data=getDemo(); const team=data.teams.find(t=>Number(t.id)===Number(teamId)); if(!team || team.demo_code !== accessCode) throw new Error("Incorrect team access code."); if(data.settings.status!=="live") throw new Error("The draft is not currently live."); demoMakePick(data, playerId, teamId); saveDemo(data);
    },

    async validateTeamCode(teamId, accessCode) {
      if (configured) return Boolean(await rpc("validate_team_code", { p_team_id: teamId, p_access_code: accessCode }));
      const team=getDemo().teams.find(t=>Number(t.id)===Number(teamId)); return Boolean(team && team.demo_code===accessCode);
    },

    subscribe(callback) {
      if (!configured) {
        const handler = () => callback();
        window.addEventListener("storage", handler);
        window.addEventListener("draft-demo-change", handler);
        return () => { window.removeEventListener("storage", handler); window.removeEventListener("draft-demo-change", handler); };
      }
      let timeout;
      const trigger = () => { clearTimeout(timeout); timeout = setTimeout(callback, 120); };
      const channel = client.channel("live-draft-updates")
        .on("postgres_changes", { event: "*", schema: "public", table: "draft_settings" }, trigger)
        .on("postgres_changes", { event: "*", schema: "public", table: "teams" }, trigger)
        .on("postgres_changes", { event: "*", schema: "public", table: "players" }, trigger)
        .on("postgres_changes", { event: "*", schema: "public", table: "picks" }, trigger)
        .subscribe();
      return () => client.removeChannel(channel);
    }
  };

  window.DraftApp = {
    api,
    formatClock(totalSeconds) {
      const seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
      return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
    },
    secondsRemaining(settings) {
      if (!settings) return 0;
      if (settings.status === "paused") return Number(settings.timer_paused_remaining ?? settings.timer_duration ?? 0);
      if (!settings.timer_end_at) return Number(settings.timer_duration ?? 0);
      return Math.max(0, Math.ceil((new Date(settings.timer_end_at).getTime() - Date.now()) / 1000));
    },
    teamById(snapshot, id) { return snapshot.teams.find(t => Number(t.id) === Number(id)); },
    playerById(snapshot, id) { return snapshot.players.find(p => Number(p.id) === Number(id)); },
    currentPick(snapshot) { return snapshot.picks.find(p => Number(p.pick_number) === Number(snapshot.settings.current_pick_number)); },
    escapeHtml(value) { return String(value ?? "").replace(/[&<>'"]/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[ch])); }
  };
})();
