// A whole game for the table of the apartment. Copy this folder and ../stage.ts to begin one of your own.
import { type Box, connect, model } from "../../stage.ts";
import { type Board, emptyCells, reply, winner } from "./rules.ts";

const TEXTS = {
  zh: {
    computer: "电脑", turn: "轮到你：点一个空格。", wait: "电脑在想…", again: "再来一局", leave: "离开",
    result: { x: "你赢了", o: "电脑赢了", draw: "平局" },
  },
  en: {
    computer: "Computer", turn: "Your turn: tap an empty square.", wait: "The computer is thinking…", again: "Play again", leave: "Leave",
    result: { x: "You win", o: "The computer wins", draw: "A draw" },
  },
};
let TEXT = TEXTS.en;

const CELL = 0.16; // metres
const ring: Box[] = Array.from({ length: 12 }, (_, at) => {
  const angle = at * Math.PI / 6;
  return { size: [0.03, 0.024, 0.02], at: [Math.cos(angle) * 0.045, Math.sin(angle) * 0.045, 0], lean: at * 30 + 90, color: "#e8b04a" };
});
const parts = {
  place: [
    { size: [1.1, 0.06, 1.1], at: [0, -0.03, 0], color: "#6b4630" }, { size: [0.12, 0.7, 0.12], at: [0, -0.4, 0], color: "#4a2f20" },
    { size: [4, 0.04, 4], at: [0, -0.77, 0], color: "#8d8478" },
  ] as Box[],
  cell: [{ size: [CELL * 0.94, CELL * 0.94, 0.01], color: "#d9cbb0" }] as Box[],
  x: [45, -45].map((lean): Box => ({ size: [0.13, 0.026, 0.02], lean, color: "#3f8fb8" })),
  o: ring,
};

let board: Board;
let thinking: ReturnType<typeof setTimeout> | undefined;

const place = (cell: number, height: number): [number, number, number] => [(cell % 3 - 1) * CELL, height, (Math.floor(cell / 3) - 1) * CELL];

function show() {
  const won = winner(board), over = won || !emptyCells(board).length;
  table.show({
    ms: 250,
    // The front of a piece looks to the player, so a quarter turn back lays it on the table.
    objects: board.flatMap((mark, cell) => [
      { id: `cell-${cell}`, piece: "cell", at: place(cell, 0.005), turn: [-90, 0, 0], ...(!mark && !over && !thinking && { touch: true as const }) },
      ...(mark ? [{ id: `mark-${cell}`, piece: mark, at: place(cell, 0.02), turn: [-90, 0, 0] as [number, number, number] }] : []),
    ]),
    seats: [over ? { say: TEXT.result[won ?? "draw"] } : {}],
    status: over ? TEXT.result[won ?? "draw"] : thinking ? TEXT.wait : TEXT.turn,
    choices: over ? [{ id: "again", label: TEXT.again, strong: true }, { id: "leave", label: TEXT.leave }] : [],
  });
}

function begin() {
  board = Array<null>(9).fill(null);
  show();
}

const table = connect({
  onStart(language) {
    TEXT = TEXTS[language];
    table.stage({ model: model(parts), seats: [{ name: TEXT.computer }] });
    begin();
  },
  onPick(id) {
    const cell = Number(id.replace("cell-", ""));
    if (thinking || winner(board) || board[cell] !== null) return;
    board = board.with(cell, "x");
    if (!winner(board) && emptyCells(board).length) {
      thinking = setTimeout(() => {
        thinking = undefined;
        board = board.with(reply(board), "o");
        show();
      }, 600);
    }
    show();
  },
  onChoose: (id) => (id === "again" ? begin() : table.exit()),
});
