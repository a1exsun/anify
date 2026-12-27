export type Mark = "x" | "o";
export type Board = (Mark | null)[];

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

export const emptyCells = (board: Board) => board.flatMap((mark, cell) => (mark ? [] : [cell]));
export const winner = (board: Board) => LINES.map(([a, b, c]) => (board[a!] === board[b!] && board[a!] === board[c!] ? board[a!] : null)).find(Boolean) ?? null;

/** The computer plays O: it wins, or stops a win, or takes the best cell that is left. A player can still beat it with two threats at once. */
export function reply(board: Board): number {
  const free = emptyCells(board);
  const wins = (mark: Mark) => free.find((cell) => winner(board.with(cell, mark)) === mark);
  return wins("o") ?? wins("x") ?? [4, 0, 2, 6, 8, 1, 3, 5, 7].find((cell) => free.includes(cell))!;
}
