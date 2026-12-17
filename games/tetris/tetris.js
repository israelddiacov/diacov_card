/**
 * TETRIS (ASCII) - Classic + Guideline
 * Faithful JavaScript port of the Rust ASCII Tetris engine & renderer.
 * Exposes window.DiacovAsciiTetris in browsers and module.exports in Node.js.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DiacovAsciiTetris = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PIECE_KINDS = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
  const ROTATIONS = [0, 1, 2, 3]; // R0, R90, R180, R270

  const BOARD_WIDTH = 10;
  const VISIBLE_HEIGHT = 20;
  const BUFFER_HEIGHT = 4;
  const TOTAL_HEIGHT = VISIBLE_HEIGHT + BUFFER_HEIGHT;

  const LOCK_DELAY_MS = 500;
  const MAX_LOCK_RESETS = 15;
  const EVENT_DISPLAY_MS = 1800;
  const HIGHSCORE_STORAGE_KEY = 'diacov_tetris_highscore';

  // Shape offsets [dx, dy] in a 4x4 local bounding box with Y pointing down.
  const PIECE_OFFSETS = {
    I: [
      [[0, 1], [1, 1], [2, 1], [3, 1]],
      [[2, 0], [2, 1], [2, 2], [2, 3]],
      [[0, 2], [1, 2], [2, 2], [3, 2]],
      [[1, 0], [1, 1], [1, 2], [1, 3]]
    ],
    O: [
      [[1, 0], [2, 0], [1, 1], [2, 1]],
      [[1, 0], [2, 0], [1, 1], [2, 1]],
      [[1, 0], [2, 0], [1, 1], [2, 1]],
      [[1, 0], [2, 0], [1, 1], [2, 1]]
    ],
    T: [
      [[1, 0], [0, 1], [1, 1], [2, 1]],
      [[1, 0], [1, 1], [2, 1], [1, 2]],
      [[0, 1], [1, 1], [2, 1], [1, 2]],
      [[1, 0], [0, 1], [1, 1], [1, 2]]
    ],
    S: [
      [[1, 0], [2, 0], [0, 1], [1, 1]],
      [[1, 0], [1, 1], [2, 1], [2, 2]],
      [[1, 1], [2, 1], [0, 2], [1, 2]],
      [[0, 0], [0, 1], [1, 1], [1, 2]]
    ],
    Z: [
      [[0, 0], [1, 0], [1, 1], [2, 1]],
      [[2, 0], [1, 1], [2, 1], [1, 2]],
      [[0, 1], [1, 1], [1, 2], [2, 2]],
      [[1, 0], [0, 1], [1, 1], [0, 2]]
    ],
    J: [
      [[0, 0], [0, 1], [1, 1], [2, 1]],
      [[1, 0], [2, 0], [1, 1], [1, 2]],
      [[0, 1], [1, 1], [2, 1], [2, 2]],
      [[1, 0], [1, 1], [0, 2], [1, 2]]
    ],
    L: [
      [[2, 0], [0, 1], [1, 1], [2, 1]],
      [[1, 0], [1, 1], [1, 2], [2, 2]],
      [[0, 1], [1, 1], [2, 1], [0, 2]],
      [[0, 0], [1, 0], [1, 1], [1, 2]]
    ]
  };

  // SRS wall kick offsets [dx, dy] in Y-down coordinates (+x right, +y down).
  const I_KICKS = {
    '0>1': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
    '1>0': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
    '1>2': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
    '2>1': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
    '2>3': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
    '3>2': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
    '3>0': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
    '0>3': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]]
  };

  const JLSTZ_KICKS = {
    '0>1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '1>0': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    '1>2': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    '2>1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '2>3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '3>2': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '3>0': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '0>3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]]
  };

  function wallKicks(kind, fromRot, toRot) {
    if (kind === 'O') return [[0, 0]];
    const key = `${fromRot}>${toRot}`;
    if (kind === 'I') return I_KICKS[key] || [[0, 0]];
    return JLSTZ_KICKS[key] || [[0, 0]];
  }

  function rotateCw(rot) {
    return (rot + 1) & 3;
  }

  function rotateCcw(rot) {
    return (rot + 3) & 3;
  }

  function pieceCells(piece) {
    const offsets = PIECE_OFFSETS[piece.kind][piece.rotation];
    return [
      [piece.x + offsets[0][0], piece.y + offsets[0][1]],
      [piece.x + offsets[1][0], piece.y + offsets[1][1]],
      [piece.x + offsets[2][0], piece.y + offsets[2][1]],
      [piece.x + offsets[3][0], piece.y + offsets[3][1]]
    ];
  }

  class SevenBag {
    constructor(rngFn) {
      this._rng = typeof rngFn === 'function' ? rngFn : Math.random;
      this.queue = [];
      this._refillIfNeeded();
    }

    _pushShuffledBag() {
      const bag = PIECE_KINDS.slice();
      for (let i = bag.length - 1; i >= 1; i--) {
        const j = Math.floor(this._rng() * (i + 1));
        const tmp = bag[i];
        bag[i] = bag[j];
        bag[j] = tmp;
      }
      for (const kind of bag) {
        this.queue.push(kind);
      }
    }

    _refillIfNeeded() {
      while (this.queue.length < 7) {
        this._pushShuffledBag();
      }
    }

    nextPiece() {
      this._refillIfNeeded();
      const next = this.queue.shift();
      this._refillIfNeeded();
      return next;
    }

    peek(count) {
      return this.queue.slice(0, count);
    }
  }

  class Board {
    constructor() {
      this.cells = this._createEmptyCells();
    }

    _createEmptyCells() {
      return Array.from({ length: TOTAL_HEIGHT }, () => Array(BOARD_WIDTH).fill(null));
    }

    clear() {
      this.cells = this._createEmptyCells();
    }

    get(x, y) {
      return this.cells[y][x];
    }

    set(x, y, val) {
      this.cells[y][x] = val;
    }

    isValid(piece) {
      const cells = pieceCells(piece);
      for (let i = 0; i < 4; i++) {
        const cx = cells[i][0];
        const cy = cells[i][1];
        if (cx < 0 || cx >= BOARD_WIDTH || cy < 0 || cy >= TOTAL_HEIGHT) {
          return false;
        }
        if (this.cells[cy][cx] !== null) {
          return false;
        }
      }
      return true;
    }

    /**
     * Locks the piece into the board.
     * Returns true if all 4 cells locked strictly above the visible area (y < BUFFER_HEIGHT).
     */
    lockPiece(piece) {
      let allAboveVisible = true;
      const cells = pieceCells(piece);
      for (let i = 0; i < 4; i++) {
        const cx = cells[i][0];
        const cy = cells[i][1];
        if (cx >= 0 && cx < BOARD_WIDTH && cy >= 0 && cy < TOTAL_HEIGHT) {
          this.cells[cy][cx] = piece.kind;
          if (cy >= BUFFER_HEIGHT) {
            allAboveVisible = false;
          }
        }
      }
      return allAboveVisible;
    }

    clearFullLines() {
      let cleared = 0;
      let writeY = TOTAL_HEIGHT;

      for (let readY = TOTAL_HEIGHT - 1; readY >= 0; readY--) {
        const row = this.cells[readY];
        let isFull = true;
        for (let x = 0; x < BOARD_WIDTH; x++) {
          if (row[x] === null) {
            isFull = false;
            break;
          }
        }
        if (isFull) {
          cleared++;
        } else {
          writeY--;
          if (writeY !== readY) {
            this.cells[writeY] = row;
          }
        }
      }

      for (let y = 0; y < writeY; y++) {
        this.cells[y] = Array(BOARD_WIDTH).fill(null);
      }

      return cleared;
    }

    ghostPiece(piece) {
      const ghost = { kind: piece.kind, rotation: piece.rotation, x: piece.x, y: piece.y };
      while (true) {
        const next = { kind: ghost.kind, rotation: ghost.rotation, x: ghost.x, y: ghost.y + 1 };
        if (!this.isValid(next)) break;
        ghost.y += 1;
      }
      return ghost;
    }
  }

  class Game {
    constructor(highScore = 0, rngFn = Math.random) {
      this._rngFn = rngFn;
      this.board = new Board();
      this.bag = new SevenBag(this._rngFn);
      this.hold = null;
      this.holdUsed = false;
      this.score = 0;
      this.highScore = highScore;
      this.level = 1;
      this.lines = 0;
      this.state = 'Playing';
      this.combo = -1;
      this.backToBack = false;
      this.lastEvent = null;

      this._gravityElapsedMs = 0;
      this._lockElapsedMs = 0;
      this._lockResets = 0;
      this._lowestY = BUFFER_HEIGHT - 1;
      this._eventTimerMs = 0;

      const first = this.bag.nextPiece();
      this.active = { kind: first, rotation: 0, x: 3, y: BUFFER_HEIGHT - 1 };
      this._spawnPiece(first);
    }

    static gravityIntervalMs(level) {
      const clamped = Math.min(20, Math.max(1, level | 0));
      const base = 0.8 - (clamped - 1) * 0.007;
      const secs = Math.pow(base, clamped - 1);
      return Math.max(16, Math.round(secs * 1000));
    }

    reset() {
      this.board.clear();
      this.bag = new SevenBag(this._rngFn);
      this.hold = null;
      this.holdUsed = false;
      this.score = 0;
      this.level = 1;
      this.lines = 0;
      this.state = 'Playing';
      this.combo = -1;
      this.backToBack = false;
      this.lastEvent = null;
      this._eventTimerMs = 0;
      const first = this.bag.nextPiece();
      this._spawnPiece(first);
    }

    nextPreview(count) {
      return this.bag.peek(count);
    }

    ghost() {
      return this.board.ghostPiece(this.active);
    }

    moveHorizontal(dx) {
      if (this.state !== 'Playing') return false;
      const candidate = { ...this.active, x: this.active.x + dx };
      if (this.board.isValid(candidate)) {
        this.active = candidate;
        this._onSuccessfulManipulation();
        return true;
      }
      return false;
    }

    rotate(clockwise) {
      if (this.state !== 'Playing') return false;
      const from = this.active.rotation;
      const to = clockwise ? rotateCw(from) : rotateCcw(from);
      const kicks = wallKicks(this.active.kind, from, to);

      for (let i = 0; i < kicks.length; i++) {
        const candidate = {
          kind: this.active.kind,
          rotation: to,
          x: this.active.x + kicks[i][0],
          y: this.active.y + kicks[i][1]
        };
        if (this.board.isValid(candidate)) {
          this.active = candidate;
          this._onSuccessfulManipulation();
          return true;
        }
      }
      return false;
    }

    softDrop() {
      if (this.state !== 'Playing') return false;
      const candidate = { ...this.active, y: this.active.y + 1 };
      if (this.board.isValid(candidate)) {
        this.active = candidate;
        this._gravityElapsedMs = 0;
        this._addScore(1);
        if (this.active.y > this._lowestY) {
          this._lowestY = this.active.y;
          this._lockElapsedMs = 0;
          this._lockResets = 0;
        }
        return true;
      }
      return false;
    }

    hardDrop() {
      if (this.state !== 'Playing') return;
      const ghost = this.ghost();
      const distance = Math.max(0, ghost.y - this.active.y);
      this.active = ghost;
      this._addScore(distance * 2);
      this._lockAndSpawn();
    }

    holdPiece() {
      if (this.state !== 'Playing' || this.holdUsed) return false;
      const current = this.active.kind;
      const nextKind = this.hold !== null ? this.hold : this.bag.nextPiece();
      this.hold = current;
      this.holdUsed = true;
      this._spawnPiece(nextKind);
      return true;
    }

    togglePause() {
      if (this.state === 'Playing') {
        this.state = 'Paused';
      } else if (this.state === 'Paused') {
        this.state = 'Playing';
      }
    }

    tick(dtMs) {
      if (this._eventTimerMs > 0) {
        this._eventTimerMs = Math.max(0, this._eventTimerMs - dtMs);
        if (this._eventTimerMs === 0) {
          this.lastEvent = null;
        }
      }

      if (this.state !== 'Playing') return;

      const interval = Game.gravityIntervalMs(this.level);
      if (this._canDrop()) {
        this._gravityElapsedMs += dtMs;
        while (this._gravityElapsedMs >= interval) {
          if (!this._stepGravityDown()) {
            this._gravityElapsedMs = 0;
            break;
          }
          this._gravityElapsedMs -= interval;
        }
      } else {
        this._gravityElapsedMs = 0;
      }

      if (!this._canDrop()) {
        this._lockElapsedMs += dtMs;
        if (this._lockElapsedMs >= LOCK_DELAY_MS) {
          this._lockAndSpawn();
        }
      }
    }

    _canDrop() {
      return this.board.isValid({ ...this.active, y: this.active.y + 1 });
    }

    _stepGravityDown() {
      const candidate = { ...this.active, y: this.active.y + 1 };
      if (this.board.isValid(candidate)) {
        this.active = candidate;
        if (this.active.y > this._lowestY) {
          this._lowestY = this.active.y;
          this._lockElapsedMs = 0;
          this._lockResets = 0;
        }
        return true;
      }
      return false;
    }

    _onSuccessfulManipulation() {
      if ((!this._canDrop() || this._lockElapsedMs > 0) && this._lockResets < MAX_LOCK_RESETS) {
        this._lockElapsedMs = 0;
        this._lockResets++;
      }
    }

    _addScore(points) {
      this.score += points;
      if (this.score > this.highScore) {
        this.highScore = this.score;
      }
    }

    _spawnPiece(kind) {
      const primary = { kind, rotation: 0, x: 3, y: BUFFER_HEIGHT - 1 };
      if (this.board.isValid(primary)) {
        this.active = primary;
      } else {
        const fallback = { ...primary, y: BUFFER_HEIGHT - 2 };
        this.active = fallback;
        if (!this.board.isValid(fallback)) {
          this.state = 'GameOver';
        }
      }
      this._gravityElapsedMs = 0;
      this._lockElapsedMs = 0;
      this._lockResets = 0;
      this._lowestY = this.active.y;
    }

    _lockAndSpawn() {
      const lockedAbove = this.board.lockPiece(this.active);
      const cleared = this.board.clearFullLines();

      if (cleared === 0) {
        this.combo = -1;
      } else {
        const lvl = this.level;
        const baseMap = { 1: 100, 2: 300, 3: 500, 4: 800 };
        let base = (baseMap[cleared] || 0) * lvl;
        let label = '';

        if (cleared === 1) {
          this.backToBack = false;
          label = 'SINGLE';
        } else if (cleared === 2) {
          this.backToBack = false;
          label = 'DOUBLE';
        } else if (cleared === 3) {
          this.backToBack = false;
          label = 'TRIPLE';
        } else if (cleared === 4) {
          if (this.backToBack) {
            base = Math.floor((base * 3) / 2);
            label = 'B2B TETRIS!';
          } else {
            this.backToBack = true;
            label = 'TETRIS!';
          }
        }

        this.combo += 1;
        const comboBonus = this.combo > 0 ? 50 * this.combo * lvl : 0;

        this._addScore(base + comboBonus);
        this.lines += cleared;
        this.level = Math.floor(this.lines / 10) + 1;

        this.lastEvent = this.combo > 0 ? `${label} x${this.combo + 1}` : label;
        this._eventTimerMs = EVENT_DISPLAY_MS;
      }

      if (lockedAbove && cleared === 0) {
        this.state = 'GameOver';
        return;
      }

      this.holdUsed = false;
      const next = this.bag.nextPiece();
      this._spawnPiece(next);
    }
  }

  /* ==========================================================================
     ASCII RENDERER (Plain 7-bit ASCII + Styled HTML for <pre>)
     ========================================================================== */
  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function hasCell(cells, x, y) {
    for (let i = 0; i < cells.length; i++) {
      if (cells[i][0] === x && cells[i][1] === y) return true;
    }
    return false;
  }

  function span(cls, text, htmlMode) {
    if (!htmlMode) return text;
    return `<span class="${cls}">${escapeHtml(text)}</span>`;
  }

  function renderPreviewRow(kind, previewRow, useColor, htmlMode) {
    const offsets = kind ? PIECE_OFFSETS[kind][0] : null;
    let out = '   ';
    for (let dx = 0; dx < 4; dx++) {
      const filled = offsets ? hasCell(offsets, dx, previewRow) : false;
      if (filled) {
        out += useColor ? span(`t-${kind}`, '[]', htmlMode) : '[]';
      } else {
        out += '  ';
      }
    }
    return out + '   ';
  }

  function renderLeftColumn(row, game, useColor, htmlMode) {
    switch (row) {
      case 0:
      case 4:
      case 6:
      case 15:
        return '+--------------+';
      case 1:
        return '| HOLD         |';
      case 2:
      case 3:
        return '|' + renderPreviewRow(game.hold, row - 2, useColor, htmlMode) + '|';
      case 5:
      case 16:
        return '                ';
      case 7:
        return '| SCORE        |';
      case 8:
        return `| ${String(game.score).padStart(12, ' ')} |`;
      case 9:
        return '| HIGH         |';
      case 10:
        return `| ${String(game.highScore).padStart(12, ' ')} |`;
      case 11:
        return '| LEVEL        |';
      case 12:
        return `| ${String(game.level).padStart(12, ' ')} |`;
      case 13:
        return '| LINES        |';
      case 14:
        return `| ${String(game.lines).padStart(12, ' ')} |`;
      case 17: {
        if (game.lastEvent) {
          const text = game.lastEvent.slice(0, 16).padEnd(16, ' ');
          return useColor ? span('t-bold', text, htmlMode) : text;
        }
        return '                ';
      }
      case 18: {
        if (game.backToBack) {
          const text = 'B2B BONUS READY ';
          return useColor ? span('t-b2b', text, htmlMode) : text;
        }
        if (game.combo > 0) {
          return `COMBO x${game.combo + 1}`.slice(0, 16).padEnd(16, ' ');
        }
        return '                ';
      }
      default:
        return '                ';
    }
  }

  function overlayLine(state, visY) {
    if (visY < 7 || visY > 12) return null;
    if (state === 'Paused') {
      const lines = {
        7: '+--------------+',
        8: '|    PAUSED    |',
        9: '| [P] Resume   |',
        10: '| [R] Restart  |',
        11: '| [Q] Quit     |',
        12: '+--------------+'
      };
      return lines[visY] || null;
    }
    if (state === 'GameOver') {
      const lines = {
        7: '+--------------+',
        8: '|  GAME  OVER  |',
        9: '|              |',
        10: '| [R] Restart  |',
        11: '| [Q] Quit     |',
        12: '+--------------+'
      };
      return lines[visY] || null;
    }
    return null;
  }

  function renderBoardCell(x, boardY, game, activeCells, ghostCells, useColor, htmlMode) {
    const showLive = game.state !== 'GameOver';

    if (showLive && hasCell(activeCells, x, boardY)) {
      if (useColor) return span(`t-${game.active.kind}`, '[]', htmlMode);
      return '##';
    }

    const locked = game.board.get(x, boardY);
    if (locked !== null) {
      if (useColor) return span(`t-${locked}`, '[]', htmlMode);
      return '[]';
    }

    if (showLive && hasCell(ghostCells, x, boardY)) {
      return useColor ? span('t-dim', '..', htmlMode) : '..';
    }

    return useColor ? span('t-dim', ' .', htmlMode) : ' .';
  }

  function renderBoardColumn(row, game, activeCells, ghostCells, useColor, htmlMode) {
    if (row === 0 || row === VISIBLE_HEIGHT + 1) {
      return '+--------------------+';
    }

    const visY = row - 1;
    const boardY = BUFFER_HEIGHT + visY;
    let out = '|';
    const banner = overlayLine(game.state, visY);

    if (banner !== null) {
      out += renderBoardCell(0, boardY, game, activeCells, ghostCells, useColor, htmlMode);
      out += useColor ? span('t-overlay', banner, htmlMode) : banner;
      out += renderBoardCell(BOARD_WIDTH - 1, boardY, game, activeCells, ghostCells, useColor, htmlMode);
    } else {
      for (let x = 0; x < BOARD_WIDTH; x++) {
        out += renderBoardCell(x, boardY, game, activeCells, ghostCells, useColor, htmlMode);
      }
    }

    return out + '|';
  }

  function renderRightColumn(row, nextPieces, useColor, htmlMode) {
    switch (row) {
      case 0:
      case 10:
        return '+--------------+';
      case 1:
        return '| NEXT         |';
      case 2:
      case 3:
        return '|' + renderPreviewRow(nextPieces[0] || null, row - 2, useColor, htmlMode) + '|';
      case 4:
      case 7:
        return '|              |';
      case 5:
      case 6:
        return '|' + renderPreviewRow(nextPieces[1] || null, row - 5, useColor, htmlMode) + '|';
      case 8:
      case 9:
        return '|' + renderPreviewRow(nextPieces[2] || null, row - 8, useColor, htmlMode) + '|';
      case 12:
      case 21:
        return '+----------------------+';
      case 13:
        return '| CONTROLS             |';
      case 14:
        return '| <-/-> A/D  Move      |';
      case 15:
        return '| Down / S   Soft Drop |';
      case 16:
        return '| Up/W/X / Z Rotate    |';
      case 17:
        return '| Space      Hard Drop |';
      case 18:
        return '| C / Shift  Hold      |';
      case 19:
        return '| P          Pause     |';
      case 20:
        return '| R          Restart   |';
      default:
        return '';
    }
  }

  function buildFrame(game, useColor, htmlMode) {
    const activeCells = pieceCells(game.active);
    const ghostCells = pieceCells(game.ghost());
    const nextPieces = game.nextPreview(3);

    const lines = [];
    const title = '  TETRIS (ASCII)  -  Classic + Guideline';
    lines.push(useColor ? span('t-title', title, htmlMode) : title);

    for (let row = 0; row <= VISIBLE_HEIGHT + 1; row++) {
      const left = renderLeftColumn(row, game, useColor, htmlMode);
      const board = renderBoardColumn(row, game, activeCells, ghostCells, useColor, htmlMode);
      const right = renderRightColumn(row, nextPieces, useColor, htmlMode);
      lines.push(`  ${left}  ${board}  ${right}`);
    }

    lines.push('  [Q / Esc] Quit   |   [P] Pause   |   [R] Restart   |   [M] Mono');
    return lines.join('\n');
  }

  function renderPlainFrame(game, useColor = true) {
    return buildFrame(game, useColor, false);
  }

  function renderHtmlFrame(game, useColor = true) {
    return buildFrame(game, useColor, true);
  }

  /* ==========================================================================
     BROWSER MOUNT CONTROLLER
     ========================================================================== */
  function loadHighScore() {
    try {
      const raw = localStorage.getItem(HIGHSCORE_STORAGE_KEY);
      const parsed = raw ? parseInt(raw, 10) : 0;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch (_) {
      return 0;
    }
  }

  function saveHighScore(score) {
    try {
      localStorage.setItem(HIGHSCORE_STORAGE_KEY, String(score));
    } catch (_) {}
  }

  function mount(preElement, options = {}) {
    if (!preElement) throw new Error('Tetris mount requires a target <pre> element.');

    let savedHigh = loadHighScore();
    const game = new Game(savedHigh);
    let useColor = options.useColor !== false;
    let rafId = null;
    let lastTime = performance.now();
    let destroyed = false;

    function syncHighScore() {
      if (game.highScore > savedHigh) {
        savedHigh = game.highScore;
        saveHighScore(savedHigh);
      }
    }

    function draw() {
      preElement.innerHTML = renderHtmlFrame(game, useColor);
    }

    function performAction(actionName) {
      if (destroyed) return;
      switch (actionName) {
        case 'left':
          game.moveHorizontal(-1);
          break;
        case 'right':
          game.moveHorizontal(1);
          break;
        case 'down':
          game.softDrop();
          break;
        case 'rotateCw':
          game.rotate(true);
          break;
        case 'rotateCcw':
          game.rotate(false);
          break;
        case 'hardDrop':
          game.hardDrop();
          break;
        case 'hold':
          game.holdPiece();
          break;
        case 'pause':
          game.togglePause();
          break;
        case 'restart':
          syncHighScore();
          game.reset();
          break;
        case 'toggleColor':
          useColor = !useColor;
          break;
        case 'quit':
          syncHighScore();
          if (typeof options.onQuit === 'function') options.onQuit();
          return;
        default:
          return;
      }
      syncHighScore();
      draw();
    }

    function onKeyDown(e) {
      if (destroyed) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const key = e.key;
      let action = null;

      if (key === 'ArrowLeft' || key === 'a' || key === 'A') action = 'left';
      else if (key === 'ArrowRight' || key === 'd' || key === 'D') action = 'right';
      else if (key === 'ArrowDown' || key === 's' || key === 'S') action = 'down';
      else if (key === 'ArrowUp' || key === 'w' || key === 'W' || key === 'x' || key === 'X') action = 'rotateCw';
      else if (key === 'z' || key === 'Z') action = 'rotateCcw';
      else if (e.code === 'Space' || key === ' ') action = 'hardDrop';
      else if (key === 'c' || key === 'C' || key === 'Shift') action = 'hold';
      else if (key === 'p' || key === 'P') action = 'pause';
      else if (key === 'r' || key === 'R') action = 'restart';
      else if (key === 'm' || key === 'M') action = 'toggleColor';
      else if (key === 'q' || key === 'Q') action = 'quit';

      if (action !== null) {
        e.preventDefault();
        e.stopPropagation();
        performAction(action);
      }
    }

    window.addEventListener('keydown', onKeyDown, true);

    function loop(now) {
      if (destroyed) return;
      const dtMs = Math.min(100, Math.max(0, Math.round(now - lastTime)));
      lastTime = now;

      game.tick(dtMs);
      syncHighScore();
      draw();
      rafId = requestAnimationFrame(loop);
    }

    draw();
    rafId = requestAnimationFrame(loop);

    return {
      destroy() {
        if (destroyed) return;
        destroyed = true;
        if (rafId !== null) cancelAnimationFrame(rafId);
        window.removeEventListener('keydown', onKeyDown, true);
        syncHighScore();
      },
      toggleColor() {
        useColor = !useColor;
        draw();
        return useColor;
      },
      isColor() {
        return useColor;
      },
      action: performAction
    };
  }

  return {
    BOARD_WIDTH,
    VISIBLE_HEIGHT,
    BUFFER_HEIGHT,
    TOTAL_HEIGHT,
    LOCK_DELAY_MS,
    MAX_LOCK_RESETS,
    PIECE_KINDS,
    ROTATIONS,
    PIECE_OFFSETS,
    wallKicks,
    SevenBag,
    Board,
    Game,
    renderPlainFrame,
    renderHtmlFrame,
    mount
  };
});
