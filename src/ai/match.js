// Reference turn loop (the Phaser scene will do the same, with animations between steps).
// agents: { [player]: (board, rules, player, ctx) => cellIndex }

import { applyMove, hasEmpty, cloneBoard } from './board.js';

export function playGame({ board, rules, moveCap = 0 }, agents, { copy = true } = {}) {
  const b = copy ? cloneBoard(board) : board;
  const order = rules.players;
  const made = { 1: 0, 2: 0, 3: 0 };
  let plies = 0;
  for (let turn = 0; ; turn++) {
    const p = order[turn % order.length];
    let movesLeft = 1;
    while (movesLeft > 0) {
      if (!hasEmpty(b)) return { winner: 0, plies, reason: 'full', board: b };
      const i = agents[p](b, rules, p, { movesLeft, turn });
      const u = i == null || i < 0 ? null : applyMove(b, p, i, rules);
      if (!u) throw new Error(`illegal move ${i} by ${p}`);
      plies++; made[p]++;
      if (u.won) return { winner: p, plies, reason: 'line', board: b };
      movesLeft += u.extra ? 0 : -1;
    }
    if (moveCap && order.every((q) => made[q] >= moveCap)) return { winner: 0, plies, reason: 'cap', board: b };
  }
}
