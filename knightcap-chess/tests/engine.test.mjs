import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const Engine = createRequire(import.meta.url)('../src/engine.js');
const E = Engine();

function fen(f) {
  const [pl, turn, cr, ep] = f.split(' ');
  const b = [];
  for (const ch of pl.replace(/\//g, '')) {
    if (/\d/.test(ch)) for (let i = 0; i < +ch; i++) b.push(null);
    else b.push({ c: ch === ch.toUpperCase() ? 'w' : 'b', t: ch.toUpperCase(), id: 'x' + b.length });
  }
  return {
    b, turn,
    cr: { wK: +cr.includes('K'), wQ: +cr.includes('Q'), bK: +cr.includes('k'), bQ: +cr.includes('q') },
    ep: ep === '-' ? -1 : 'abcdefgh'.indexOf(ep[0]) + (8 - +ep[1]) * 8, half: 0, full: 1,
  };
}
const perft = (s, d) => d === 0 ? 1 : E.legal(s).reduce((n, m) => n + perft(E.make(s, m), d - 1), 0);
const sq = (n) => (8 - +n[1]) * 8 + 'abcdefgh'.indexOf(n[0]);
const play = (s, sans) => sans.reduce((st, san) => {
  const all = E.legal(st), m = all.find((x) => E.san(st, x, all) === san);
  assert.ok(m, `illegal move ${san}`);
  return E.make(st, m);
}, s);

// Standard perft counts; they cover castling, en passant, promotion and pins.
test('perft: start position depth 4', () => assert.equal(perft(E.initial(), 4), 197281));
test('perft: kiwipete depth 3', () => assert.equal(perft(fen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -'), 3), 97862));
test('perft: rook endgame depth 4', () => assert.equal(perft(fen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -'), 4), 43238));
test('perft: promotions depth 3', () => assert.equal(perft(fen('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -'), 3), 9467));

test('SAN covers checks, castling and disambiguation', () => {
  const s = play(E.initial(), ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'O-O', 'Bc5', 'd3', 'd6', 'Nc3', 'O-O', 'Bg5', 'h6']);
  const all = E.legal(s);
  const sans = all.map((m) => E.san(s, m, all));
  assert.ok(sans.includes('Bxf6'));
  assert.ok(sans.includes('Bxf7+'));
  const s2 = fen('7k/8/8/8/8/8/8/N3N2K w - -');
  const all2 = E.legal(s2);
  const sans2 = all2.map((m) => E.san(s2, m, all2));
  assert.ok(sans2.includes('Nac2') && sans2.includes('Nec2'), 'file disambiguation');
});

test("fool's mate is checkmate", () => {
  const s = play(E.initial(), ['f3', 'e5', 'g4', 'Qh4#']);
  assert.equal(E.legal(s).length, 0);
  assert.ok(E.inCheck(s, 'w'));
});

test('stalemate has no legal moves and no check', () => {
  const s = fen('7k/5Q2/6K1/8/8/8/8/8 b - -');
  assert.equal(E.legal(s).length, 0);
  assert.equal(E.inCheck(s, 'b'), false);
});

test('every bot level finds mate in one', () => {
  const s = fen('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq -');
  for (const level of [1, 2]) assert.deepEqual(E.best(s, level), { from: sq('h5'), to: sq('f7'), promo: null });
});

test('bot plays a legal move from the start position at every level', () => {
  const s = E.initial(), legal = E.legal(s);
  for (const level of [0, 1, 2]) {
    const m = E.best(s, level);
    assert.ok(legal.some((x) => x.from === m.from && x.to === m.to), `level ${level}`);
  }
});

test('engine source is self-contained for the Web Worker', () => {
  // The page rebuilds the engine in a Worker from Engine.toString(); it must not need outer scope.
  const W = new Function(Engine.toString() + '\nreturn Engine;')();
  assert.equal(W().legal(W().initial()).length, 20);
});
