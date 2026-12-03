// src/logic/expected.js
//
// Elo-basert forventning for en kamp, bygget på hele kamphistorikken.
//  - Alle spillere starter på START.
//  - Et lag får snittrating for spillerne i laget.
//  - Kamper gås gjennom i kronologisk rekkefølge, og ratingen oppdateres etter hver kamp.
//  - Singel og dobbel bruker samme rating per spiller.

const START = 1000;
const K = 32;

function avg(values) {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

// Sannsynlighet for at lag A vinner, gitt ratingene
function expected(ratingA, ratingB) {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

// Bygger ratingene for alle spillere ut fra historikken
export function buildRatings(matches, sessions) {
  const ratings = {};
  const getR = (id) => (id in ratings ? ratings[id] : START);

  // Tidspunkt per økt, brukt til å sortere kampene kronologisk
  const sessionTime = {};
  (sessions || []).forEach((s) => { sessionTime[s.id] = s.created_at || s.date || ""; });

  const sorted = (matches || [])
    .filter((m) => m.session_id in sessionTime)
    .sort((a, b) => {
      const ta = sessionTime[a.session_id];
      const tb = sessionTime[b.session_id];
      if (ta !== tb) return ta < tb ? -1 : 1;
      return (a.match_number ?? 0) - (b.match_number ?? 0);
    });

  for (const m of sorted) {
    const t1 = [m.team1_p1, m.team1_p2].filter(Boolean);
    const t2 = [m.team2_p1, m.team2_p2].filter(Boolean);
    if (t1.length === 0 || t2.length === 0) continue;

    const e1 = expected(avg(t1.map(getR)), avg(t2.map(getR)));
    const s1 = m.winner === 1 ? 1 : 0;

    // Beregn begge sider før oppdatering, så ingen spiller påvirkes to ganger
    const updates = [
      ...t1.map((id) => [id, getR(id) + K * (s1 - e1)]),
      ...t2.map((id) => [id, getR(id) + K * ((1 - s1) - (1 - e1))]),
    ];
    updates.forEach(([id, r]) => { ratings[id] = r; });
  }

  return ratings;
}

// Sannsynlighet (0–1) for at lag 1 vinner, gitt dagens oppsett
export function winProbability(ratings, team1, team2) {
  const r = (id) => (id in ratings ? ratings[id] : START);
  const t1 = team1.filter(Boolean);
  const t2 = team2.filter(Boolean);
  if (t1.length === 0 || t2.length === 0) return 0.5;
  return expected(avg(t1.map(r)), avg(t2.map(r)));
}
