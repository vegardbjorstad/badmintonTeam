// src/components/MatchEditModal.jsx

import { useState } from "react";

export default function MatchEditModal({ match, playerName, onClose, onSave, onDelete }) {
  const [t1, setT1] = useState(String(match.score_team1));
  const [t2, setT2] = useState(String(match.score_team2));
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isSingles = (match.match_type || "doubles") === "singles";
  const label1 = isSingles
    ? playerName(match.team1_p1)
    : `${playerName(match.team1_p1)}/${playerName(match.team1_p2)}`;
  const label2 = isSingles
    ? playerName(match.team2_p1)
    : `${playerName(match.team2_p1)}/${playerName(match.team2_p2)}`;

  const n1 = parseInt(t1, 10);
  const n2 = parseInt(t2, 10);
  const valid = Number.isInteger(n1) && Number.isInteger(n2) && n1 >= 0 && n2 >= 0 && n1 !== n2;

  async function handleSave() {
    setBusy(true);
    const ok = await onSave(n1, n2);
    setBusy(false);
    if (ok) onClose();
  }

  async function handleDelete() {
    setBusy(true);
    const ok = await onDelete();
    setBusy(false);
    if (ok) onClose();
  }

  const inputStyle = {
    width: 64, height: 56, textAlign: "center",
    fontFamily: "'Barlow Condensed',sans-serif", fontSize: 28, fontWeight: 800,
    background: "#0a1628", color: "#f8fafc",
    border: "2px solid #1e3a5f", borderRadius: 12,
  };

  return (
    <div style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)",
      zIndex: 1100, display: "flex", alignItems: "center", justifyContent: "center", padding: 24,
    }}>
      <div style={{ background: "#0f172a", border: "2px solid #334155", borderRadius: 20, padding: 28, maxWidth: 360, width: "100%" }}>
        <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 22, fontWeight: 800, color: "#f8fafc", marginBottom: 16 }}>
          Rediger kamp
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", gap: 10, marginBottom: 12 }}>
          <div style={{ fontSize: 13, color: "#94a3b8", textAlign: "center" }}>{label1}</div>
          <div style={{ fontSize: 14, color: "#475569" }}>mot</div>
          <div style={{ fontSize: 13, color: "#94a3b8", textAlign: "center" }}>{label2}</div>

          <input
            type="number" inputMode="numeric" min={0}
            value={t1} onChange={(e) => setT1(e.target.value)}
            style={{ ...inputStyle, justifySelf: "center" }}
          />
          <div style={{ color: "#475569", fontWeight: 800 }}>–</div>
          <input
            type="number" inputMode="numeric" min={0}
            value={t2} onChange={(e) => setT2(e.target.value)}
            style={{ ...inputStyle, justifySelf: "center" }}
          />
        </div>

        {n1 === n2 && t1 !== "" && (
          <div style={{ fontSize: 12, color: "#f59e0b", marginBottom: 12, textAlign: "center" }}>
            Uavgjort er ikke mulig
          </div>
        )}

        <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
          <button
            onClick={onClose} disabled={busy}
            style={{ flex: 1, height: 50, borderRadius: 14, border: "2px solid #1e3a5f", background: "none", color: "#94a3b8", fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 800, fontSize: 15, cursor: "pointer" }}
          >
            Avbryt
          </button>
          <button
            onClick={handleSave} disabled={!valid || busy}
            style={{ flex: 1, height: 50, borderRadius: 14, border: "none", background: valid ? "linear-gradient(135deg,#0ea5e9,#0369a1)" : "#1e293b", color: "#fff", fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 800, fontSize: 16, cursor: valid ? "pointer" : "default" }}
          >
            Lagre
          </button>
        </div>

        <button
          onClick={confirmDelete ? handleDelete : () => setConfirmDelete(true)}
          disabled={busy}
          style={{ width: "100%", marginTop: 12, height: 44, borderRadius: 12, border: "2px solid #7f1d1d", background: confirmDelete ? "#7f1d1d" : "none", color: confirmDelete ? "#fff" : "#ef4444", fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 14, cursor: "pointer" }}
        >
          {confirmDelete ? "Bekreft sletting av kampen" : "🗑 Slett kampen"}
        </button>
      </div>
    </div>
  );
}
