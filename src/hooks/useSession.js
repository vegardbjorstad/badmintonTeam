// src/hooks/useSession.js

import { useState, useEffect, useRef } from "react";
import supabase from "../logic/supabase";
import generateNextMatch from "../logic/matchGenerator";
import { computeStats } from "../logic/stats";

export function useSession(players, club) {
  // ── Pågående økt ──
  const [session, setSession]               = useState(null);
  const [matchHistory, setMatchHistory]     = useState([]);
  const [waitingQueue, setWaitingQueue]     = useState([]);
  const [currentMatch, setCurrentMatch]     = useState(null);
  const [matchNumber, setMatchNumber]       = useState(1);
  const [score, setScore]                   = useState({ t1: 0, t2: 0 });
  const [sessionMatches, setSessionMatches] = useState([]);

  // ── Data fra DB ──
  const [allSessions, setAllSessions] = useState([]);
  const [allMatches, setAllMatches]   = useState([]);
  const [allPauses, setAllPauses]     = useState([]);

  // ── UI-tilstand ──
  const [loading, setLoading]               = useState(false);
  const [toast, setToast]                   = useState(null);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [showAddPlayers, setShowAddPlayers] = useState(false);
  const [checkedIn, setCheckedIn]           = useState([]);
  const [postMatchChoice, setPostMatchChoice] = useState(null); // "auto"|"manual"|"revenge"|"players"|null
  const [lastSavedMatch, setLastSavedMatch]   = useState(null); // for revansje
  const toastTimer = useRef(null);

  const showToast = (msg, type = "info") => {
    clearTimeout(toastTimer.current);
    setToast({ msg, type });
    toastTimer.current = setTimeout(() => setToast(null), 2800);
  };

  useEffect(() => {
    if (!club) return;
    setAllSessions([]); setAllMatches([]); setAllPauses([]);
    loadAll();
  }, [club?.id]);

  useEffect(() => {
    if (!session) return;
    const ch = supabase
      .channel(`sess-${session.id}`)
      .on("postgres_changes",
        { event: "INSERT", schema: "public", table: "matches", filter: `session_id=eq.${session.id}` },
        () => loadSessionMatches(session.id))
      .subscribe();
    return () => supabase.removeChannel(ch);
  }, [session]);

  async function loadAll() {
    if (!club) return;
    const [{ data: sessions }, { data: matches }, { data: pauses }] = await Promise.all([
      supabase.from("sessions").select("*").eq("club_id", club.id).order("date", { ascending: false }),
      supabase.from("matches").select("*").eq("club_id", club.id),
      supabase.from("match_pauses").select("*").eq("club_id", club.id),
    ]);
    if (sessions) setAllSessions(sessions);
    if (matches)  setAllMatches(matches);
    if (pauses)   setAllPauses(pauses);
  }

  async function loadSessionMatches(sessionId) {
    const { data } = await supabase
      .from("matches").select("*").eq("session_id", sessionId).order("match_number");
    if (data) setSessionMatches(data);
  }

  async function startSession(activePlayers) {
    if (checkedIn.length < 2) { showToast("Minst 2 spillere!", "error"); return; }
    setLoading(true);
    const { data, error } = await supabase.from("sessions")
      .insert({ date: new Date().toISOString().slice(0, 10), club_id: club.id })
      .select().single();
    setLoading(false);
    if (error || !data) { showToast("Kunne ikke starte økt", "error"); return; }
    setSession(data);
    setMatchHistory([]); setWaitingQueue([]); setMatchNumber(1); setSessionMatches([]);
    setCurrentMatch(null);
    setScore({ t1: 0, t2: 0 });
    setPostMatchChoice("first"); // vis valg for første kamp
    return true;
  }

  // Det som skjer når man avslutter en økt. Returnerer ID-en til den avsluttede økta,
  // slik at App kan gå til statistikken for økta.
  async function endSession() {
    setShowEndConfirm(false);
    const endedSession = session; // ta vare på økta før state nulles
    await supabase.from("sessions")
      .update({ note: `Avsluttet – ${sessionMatches.length} kamper` })
      .eq("id", session.id);
    await loadAll();
    setSession(null); setCurrentMatch(null);
    setSessionMatches([]); setMatchHistory([]); setCheckedIn([]);
    showToast("Økt avsluttet ✓", "success");
    return endedSession.id;
  }

  async function saveMatch(activePlayers) {
    if (!currentMatch || !session) return;
    const { team1, team2 } = currentMatch;
    const winner = score.t1 > score.t2 ? 1 : 2;
    setLoading(true);

    const { data: savedMatch, error } = await supabase.from("matches").insert({
      session_id: session.id, match_number: matchNumber, club_id: club.id,
      team1_p1: team1[0], team1_p2: team1[1] ?? null,
      team2_p1: team2[0], team2_p2: team2[1] ?? null,
      score_team1: score.t1, score_team2: score.t2, winner,
      match_type: currentMatch.match_type || "doubles",
    }).select().single();

    if (error || !savedMatch) { setLoading(false); showToast("Feil ved lagring", "error"); return; }
    if (currentMatch.sitting.length > 0) {
      await supabase.from("match_pauses").insert(
        currentMatch.sitting.map((pid) => ({
          match_id: savedMatch.id, player_id: pid,
          session_id: session.id, club_id: club.id,
        }))
      );
    }
    setLoading(false);
    loadAll();
    const newHistory = [...matchHistory, { team1, team2, match_type: currentMatch.match_type || "doubles" }];
    setMatchHistory(newHistory);
    setMatchNumber((n) => n + 1);
    setLastSavedMatch({ team1, team2, match_type: currentMatch.match_type || "doubles" });
    showToast("Kamp lagret ✓", "success");
    setCurrentMatch(null);
    setPostMatchChoice("post"); // vis valg etter kamp
  }

  async function undoLast(activePlayers) {
    if (sessionMatches.length === 0) { showToast("Ingen kamp å angre", "error"); return; }
    const last = sessionMatches[sessionMatches.length - 1];
    setLoading(true);
    await supabase.from("matches").delete().eq("id", last.id);
    setLoading(false);
    const newHistory = matchHistory.slice(0, -1);
    setMatchHistory(newHistory);
    setMatchNumber((n) => Math.max(1, n - 1));
    loadAll();
    loadSessionMatches(session.id);
    showToast("Angret ✓", "info");
    const matchType = currentMatch?.match_type || "doubles";
    const relevantHistory = newHistory.filter(m => (m.match_type || "doubles") === matchType);
    setCurrentMatch(generateNextMatch(activePlayers, relevantHistory, waitingQueue, matchType));
    setScore({ t1: 0, t2: 0 });
  }

  async function updateMatchScore(matchId, t1, t2) {
    if (t1 === t2 || t1 < 0 || t2 < 0) { showToast("Ugyldig resultat", "error"); return false; }
    const winner = t1 > t2 ? 1 : 2;
    const { data, error } = await supabase.from("matches")
      .update({ score_team1: t1, score_team2: t2, winner })
      .eq("id", matchId)
      .select();
    // Uten .select() og denne sjekken ser en blokkert UPDATE (RLS) ut som suksess
    if (error || !data || data.length === 0) {
      console.error("updateMatchScore feilet", error, data);
      showToast("Kunne ikke lagre endringen i databasen", "error");
      return false;
    }
    await loadAll();
    showToast("Kamp oppdatert ✓", "success");
    return true;
  }

  // Låser en økt i historikken: kamper kan ikke lenger redigeres og økta kan ikke slettes i appen.
  // Krever kolonnen sessions.locked (boolean, default false) i Supabase.
  async function lockSession(sessionId) {
    const { data, error } = await supabase.from("sessions")
      .update({ locked: true })
      .eq("id", sessionId)
      .select();
    if (error || !data || data.length === 0) {
      console.error("lockSession feilet", error, data);
      showToast("Kunne ikke låse økten", "error");
      return false;
    }
    await loadAll();
    showToast("Økt låst 🔒", "success");
    return true;
  }

  async function deleteMatch(matchId) {
    await supabase.from("match_pauses").delete().eq("match_id", matchId);
    const { data, error } = await supabase.from("matches").delete().eq("id", matchId).select();
    if (error || !data || data.length === 0) {
      console.error("deleteMatch feilet", error, data);
      showToast("Kunne ikke slette kampen i databasen", "error");
      return false;
    }
    await loadAll();
    showToast("Kamp slettet ✓", "info");
    return true;
  }

 function discardMatch(activePlayers) {
  showToast("Kamp forkastet — ny kamp generert", "info");
  const matchType = currentMatch?.match_type || "doubles";
  const relevantHistory = matchHistory.filter(m => (m.match_type || "doubles") === matchType);
  const tempHistory = currentMatch
    ? [...relevantHistory, { team1: currentMatch.team1, team2: currentMatch.team2, match_type: matchType }]
    : relevantHistory;
  const next = generateNextMatch(activePlayers, tempHistory, waitingQueue, matchType);
  setCurrentMatch(next);
  setWaitingQueue(next?.sitting || []);
  setScore({ t1: 0, t2: 0 });
}

function chooseAutoMatch(activePlayers, matchType = "doubles") {
  const relevantHistory = matchHistory.filter(m => (m.match_type || "doubles") === matchType);
  const next = generateNextMatch(activePlayers, relevantHistory, waitingQueue, matchType);
  if (!next) { showToast("Ikke nok spillere for denne kamptypen", "error"); return; }
  setCurrentMatch({ ...next, match_type: matchType });
  setWaitingQueue(next?.sitting || []);
  setScore({ t1: 0, t2: 0 });
  setPostMatchChoice(null);
}

function setManualMatch(team1, team2, activePlayers, matchType = "doubles") {
  const sitting = activePlayers.map(p => p.id).filter(id => !team1.includes(id) && !team2.includes(id));
  setCurrentMatch({ team1, team2, sitting, match_type: matchType });
  setWaitingQueue(sitting);
  setScore({ t1: 0, t2: 0 });
  setPostMatchChoice(null);
}

function chooseRevenge() {
  if (!lastSavedMatch) return;
  setCurrentMatch({ team1: lastSavedMatch.team2, team2: lastSavedMatch.team1, sitting: currentMatch?.sitting || waitingQueue, match_type: lastSavedMatch.match_type || "doubles" });
  setScore({ t1: 0, t2: 0 });
  setPostMatchChoice(null);
}

  function addPlayerToOngoingSession(playerId, playerName, activePlayers) {
    setCheckedIn((prev) => [...prev, playerId]);

    // Nullstill matchHistory slik at rotasjonen starter pa nytt for alle 5+
    // Den nye spilleren er likestilt med de andre (alle har 0 kamper i ny runde)
    setMatchHistory([]);
    setWaitingQueue([]);

    // Generer forste kamp i den nye rotasjonen
    const allPlayers = [...activePlayers, { id: playerId }];
    const next = generateNextMatch(allPlayers, [], []);
    setCurrentMatch(next);
    setWaitingQueue(next?.sitting || []);
    setScore({ t1: 0, t2: 0 });

    showToast(`${playerName} lagt til — rotasjon startet pa nytt`, "success");
  }

  // ── Fjern spiller underveis ──────────────────────────────────────────────
  function removePlayerFromSession(playerId, pName, activePlayers, currentMatchSnap, matchHistorySnap) {
    // 1. Fjern fra checkedIn og waitingQueue
    setCheckedIn((prev) => prev.filter((id) => id !== playerId));
    setWaitingQueue((prev) => prev.filter((id) => id !== playerId));

    // 2. Spillere som er igjen
    const remainingPlayers = activePlayers.filter((p) => p.id !== playerId);

    if (remainingPlayers.length < 4) {
      setCurrentMatch(null);
      showToast(`${pName} fjernet — for få spillere igjen`, "warning");
      return;
    }

    // 3. Var spilleren i pågående kamp?
    const inCurrentMatch =
      currentMatchSnap &&
      [...currentMatchSnap.team1, ...currentMatchSnap.team2].includes(playerId);

    // 4. Rydd opp i waiting-køen (uten den fjernede)
    const cleanQueue = (waitingQueue).filter((id) => id !== playerId);

    // 5. Generer ny kamp med de gjenværende
    const next = generateNextMatch(remainingPlayers, matchHistorySnap, cleanQueue);
    setCurrentMatch(next);
    setWaitingQueue(next?.sitting || []);
    setScore({ t1: 0, t2: 0 });

    if (inCurrentMatch) {
      showToast(`${pName} fjernet — ny kamp generert`, "info");
    } else {
      showToast(`${pName} er ute av økta`, "info");
    }
  }

  async function softDeleteSession(sessionId) {
    const { error } = await supabase.from("sessions")
      .update({ deleted_at: new Date().toISOString() }).eq("id", sessionId);
    if (error) { showToast("Feil: klarte ikke å slette økten", "error"); return; }
    await loadAll();
    showToast("Økt flyttet til arkiv", "warning");
  }



  // ── Skjul økt fra arkiv (data beholdes i DB) ───────────────────────────
  async function hideSession(sessionId) {
    const { error } = await supabase.from("sessions")
      .update({ hidden: true }).eq("id", sessionId);
    if (error) { showToast("Feil: kunne ikke skjule økten", "error"); return; }
    await loadAll();
    showToast("Økt skjult fra arkiv ✓", "info");
  }

  async function restoreSession(sessionId) {
    await supabase.from("sessions").update({ deleted_at: null }).eq("id", sessionId);
    await loadAll();
    showToast("Økt gjenopprettet ✓", "success");
  }

  // ── Permanent sletting av økt ───────────────────────────────────────────────
  async function permanentDeleteSession(sessionId) {
    // Steg 1: Hent alle match-IDer for denne økten
    const { data: matchRows } = await supabase
      .from("matches")
      .select("id")
      .eq("session_id", sessionId);

    const matchIds = (matchRows || []).map((m) => m.id);

    // Steg 2: Slett match_pauses som refererer til disse kampene
    if (matchIds.length > 0) {
      const { error: e1 } = await supabase
        .from("match_pauses")
        .delete()
        .in("match_id", matchIds);
      if (e1) { showToast("Feil ved sletting av pauser", "error"); console.error(e1); return; }
    }

    // Steg 3: Slett match_pauses via session_id (sikkerhetsnett)
    await supabase.from("match_pauses").delete().eq("session_id", sessionId);

    // Steg 4: Slett kamper
    const { error: e2 } = await supabase
      .from("matches")
      .delete()
      .eq("session_id", sessionId);
    if (e2) { showToast("Feil ved sletting av kamper", "error"); console.error(e2); return; }

    // Steg 5: Slett økten
    const { error: e3 } = await supabase
      .from("sessions")
      .delete()
      .eq("id", sessionId);
    if (e3) { showToast("Feil ved sletting av økt", "error"); console.error(e3); return; }

    await loadAll();
    showToast("Økt slettet permanent ✓", "info");
  }

  // ── Avledede verdier ──
  const sessionPauses = allPauses.filter((p) => p.session_id === session?.id);
  const sessionStats        = computeStats(sessionMatches, sessionPauses, players, "doubles");
  const sessionStatsSingles = computeStats(sessionMatches, sessionPauses, players, "singles");

  const activeMatches = allMatches.filter((m) => {
    const s = allSessions.find((s) => s.id === m.session_id);
    return !s?.deleted_at;
  });
  const activePauses = allPauses.filter((p) => {
    const s = allSessions.find((s) => s.id === p.session_id);
    return !s?.deleted_at;
  });
  const totalStats          = computeStats(activeMatches, activePauses, players, "doubles");
  const totalStatsSingles   = computeStats(activeMatches, activePauses, players, "singles");

  const sessionList = allSessions
    .filter((s) => !s.deleted_at && !s.hidden)
    .map((s) => {
      const sMatches = allMatches.filter((m) => m.session_id === s.id);
      const sPauses  = allPauses.filter((p) => p.session_id === s.id);
      const participantIds = [
        ...new Set(sMatches.flatMap((m) => [m.team1_p1, m.team1_p2, m.team2_p1, m.team2_p2])),
      ];
      return { ...s, matchCount: sMatches.length, participantIds, sMatches, sPauses };
    })
    .filter((s) => s.matchCount > 0);

  return {
    session, setSession,
    matchHistory, waitingQueue,
    currentMatch, matchNumber,
    score, setScore,
    sessionMatches,
    allSessions, allMatches, allPauses,
    loading, toast, showToast,
    showEndConfirm, setShowEndConfirm,
    showAddPlayers, setShowAddPlayers,
    checkedIn, setCheckedIn,
    postMatchChoice, setPostMatchChoice,
    lastSavedMatch,
    loadAll,
    startSession, endSession,
    updateMatchScore, deleteMatch, lockSession,
    saveMatch, undoLast,
    chooseAutoMatch, setManualMatch, chooseRevenge,
    addPlayerToOngoingSession,
    discardMatch,
    removePlayerFromSession,
    softDeleteSession, hideSession, restoreSession, permanentDeleteSession,
    sessionStats, sessionStatsSingles, totalStats, totalStatsSingles, sessionList,
  };
}
