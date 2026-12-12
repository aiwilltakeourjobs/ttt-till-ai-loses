// Exact "forced win" search for small boards (tests only, not used by the game).
// forcedWinIn(blocked, maxX): the fewest stones the first player needs to force a line of K
// whatever the defence, counting from an empty board with `blocked` cells (rocks); Infinity if more
// than maxX. Plain cells only (no bombs / slides). Fine up to ~6x6 at maxX 4, 4x4 at any depth.
export function makeForcedWin(n, K) {
  const N = n * n, lines = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    const L = [];
    for (let k = 0; k < K; k++) {
      const xx = x + dx * k, yy = y + dy * k;
      if (xx < 0 || yy < 0 || xx >= n || yy >= n) break;
      L.push(yy * n + xx);
    }
    if (L.length === K) lines.push(L);
  }
  const byCell = Array.from({ length: N }, () => []);
  lines.forEach((L, li) => L.forEach((c) => byCell[c].push(li)));
  const wins = (c, i, p) => byCell[i].some((li) => lines[li].every((q) => q === i || c[q] === p));
  const memo = new Map();
  // can player 1 (to move) complete a line with at most d more stones?
  function xWins(c, d) {
    if (d <= 0) return false;
    const key = c.join('') + d;
    if (memo.has(key)) return memo.get(key);
    let res = false;
    const empties = [];
    for (let i = 0; i < N; i++) if (c[i] === 0) empties.push(i);
    for (const i of empties) if (wins(c, i, 1)) { res = true; break; }
    if (!res && d > 1) {
      const oThreat = empties.filter((i) => wins(c, i, 2)); // must block (two threats: lost)
      const cand = oThreat.length ? (oThreat.length > 1 ? [] : oThreat) : empties;
      for (const i of cand) {
        c[i] = 1;
        const rest = empties.filter((q) => q !== i);
        let all = rest.length > 0 && !rest.some((q) => wins(c, q, 2));
        if (all) for (const j of rest) { c[j] = 2; const ok = xWins(c, d - 1); c[j] = 0; if (!ok) { all = false; break; } }
        c[i] = 0;
        if (all) { res = true; break; }
      }
    }
    memo.set(key, res);
    return res;
  }
  return (blocked, maxX) => {
    memo.clear();
    const c = new Array(N).fill(0);
    for (const b of blocked) c[b] = 9;
    for (let d = 1; d <= maxX; d++) if (xWins(c, d)) return d;
    return Infinity;
  };
}
