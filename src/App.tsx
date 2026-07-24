import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Chess, SQUARES } from 'chess.js'
import type { Color, Square } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import { Engine } from './engine'
import { sounds } from './sound'

type Level = 'easy' | 'medium' | 'hard'
type PromotionPiece = 'q' | 'r' | 'b' | 'n'

type GameOverInfo = {
  title: string
  subtitle: string
}

type PendingPromotion = {
  from: Square
  to: Square
  color: Color
}

const LEVEL_SETTINGS: Record<Level, { depth: number; skill: number; label: string }> = {
  easy: { depth: 4, skill: 2, label: 'Easy' },
  medium: { depth: 8, skill: 10, label: 'Medium' },
  hard: { depth: 14, skill: 20, label: 'Hard' },
}

const PROMOTION_GLYPHS: Record<Color, Record<PromotionPiece, string>> = {
  w: { q: '♕', r: '♖', b: '♗', n: '♘' },
  b: { q: '♛', r: '♜', b: '♝', n: '♞' },
}

const PROMOTION_NAMES: Record<PromotionPiece, string> = {
  q: 'Queen',
  r: 'Rook',
  b: 'Bishop',
  n: 'Knight',
}

function getGameOverInfo(game: Chess): GameOverInfo | null {
  if (game.isCheckmate()) {
    const winner = game.turn() === 'w' ? 'Black' : 'White'
    return {
      title: winner === 'White' ? 'You win' : 'Engine wins',
      subtitle: `Checkmate — ${winner} wins`,
    }
  }
  if (game.isStalemate()) return { title: 'Draw', subtitle: 'Stalemate' }
  if (game.isThreefoldRepetition()) return { title: 'Draw', subtitle: 'Threefold repetition' }
  if (game.isInsufficientMaterial()) return { title: 'Draw', subtitle: 'Insufficient material' }
  if (game.isDraw()) return { title: 'Draw', subtitle: '50-move rule' }
  return null
}

function findKingSquare(game: Chess, color: Color): Square | null {
  return SQUARES.find((sq) => {
    const piece = game.get(sq)
    return !!piece && piece.type === 'k' && piece.color === color
  }) ?? null
}

function App() {
  const gameRef = useRef(new Chess())
  const engineRef = useRef<Engine | null>(null)
  const boardWrapRef = useRef<HTMLDivElement>(null)
  const historyListRef = useRef<HTMLDivElement>(null)
  const startingTimeouts = useRef<number[]>([])

  const [fen, setFen] = useState(gameRef.current.fen())
  const [thinking, setThinking] = useState(false)
  const [level, setLevel] = useState<Level>('medium')
  const [gameOver, setGameOver] = useState<GameOverInfo | null>(null)
  const [boardWidth, setBoardWidth] = useState(480)
  const [inCheck, setInCheck] = useState(false)
  const [moveFrom, setMoveFrom] = useState<Square | null>(null)
  const [starting, setStarting] = useState(false)
  const [playerColor, setPlayerColor] = useState<Color>('w')
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null)
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null)
  const [soundEnabled, setSoundEnabled] = useState(true)

  const boardLocked = thinking || starting || !!gameOver || !!pendingPromotion

  useEffect(() => {
    engineRef.current = new Engine()
    const engine = engineRef.current
    return () => engine.terminate()
  }, [])

  useEffect(() => {
    const el = boardWrapRef.current
    if (!el) return
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width
      if (width) setBoardWidth(Math.floor(width))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    return () => {
      startingTimeouts.current.forEach((id) => window.clearTimeout(id))
    }
  }, [])

  const historySan = useMemo(() => gameRef.current.history(), [fen])
  const movePairs = useMemo(() => {
    const pairs: { white: string; black?: string }[] = []
    for (let i = 0; i < historySan.length; i += 2) {
      pairs.push({ white: historySan[i], black: historySan[i + 1] })
    }
    return pairs
  }, [historySan])

  useEffect(() => {
    const el = historyListRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [historySan.length])

  const legalTargets = useMemo(() => {
    if (!moveFrom) return []
    return gameRef.current.moves({ square: moveFrom, verbose: true }).map((m) => m.to)
  }, [moveFrom, fen])

  function playMoveSound(over: GameOverInfo | null, check: boolean, captured: boolean) {
    if (!soundEnabled) return
    if (over) sounds.gameEnd()
    else if (check) sounds.check()
    else if (captured) sounds.capture()
    else sounds.move()
  }

  function syncGameState() {
    const game = gameRef.current
    const over = getGameOverInfo(game)
    const check = game.isCheck()
    setGameOver(over)
    setInCheck(check)
    return { over, check }
  }

  function canSelect(square: Square) {
    const game = gameRef.current
    const piece = game.get(square)
    return !!piece && piece.color === playerColor && piece.color === game.turn()
  }

  function findLegalMove(from: Square, to: Square) {
    return gameRef.current.moves({ square: from, verbose: true }).find((m) => m.to === to)
  }

  function applyMove(from: Square, to: Square, promotion: PromotionPiece = 'q') {
    const game = gameRef.current
    try {
      const move = game.move({ from, to, promotion })
      setFen(game.fen())
      setLastMove({ from, to })
      const { over, check } = syncGameState()
      playMoveSound(over, check, move.isCapture())
    } catch {
      return false
    }
    void maybeEngineMove(playerColor)
    return true
  }

  function tryMove(from: Square, to: Square): boolean {
    const match = findLegalMove(from, to)
    if (!match) return false
    if (match.promotion) {
      setPendingPromotion({ from, to, color: gameRef.current.turn() })
      return true
    }
    return applyMove(from, to)
  }

  function selectPromotion(piece: PromotionPiece) {
    if (!pendingPromotion) return
    applyMove(pendingPromotion.from, pendingPromotion.to, piece)
    setPendingPromotion(null)
    setMoveFrom(null)
  }

  function cancelPromotion() {
    setPendingPromotion(null)
    setMoveFrom(null)
  }

  async function maybeEngineMove(activeColor: Color) {
    const game = gameRef.current
    const engine = engineRef.current
    if (!engine || game.isGameOver() || game.turn() === activeColor) return

    setThinking(true)
    const { depth, skill } = LEVEL_SETTINGS[level]
    engine.setSkillLevel(skill)
    const best = await engine.getBestMove(game.fen(), depth)
    if (best) {
      try {
        const from = best.slice(0, 2) as Square
        const to = best.slice(2, 4) as Square
        const promo = (best.slice(4) || undefined) as PromotionPiece | undefined
        const move = game.move({ from, to, promotion: promo })
        setFen(game.fen())
        setLastMove({ from, to })
        const { over, check } = syncGameState()
        playMoveSound(over, check, move.isCapture())
      } catch {
        // engine returned an unplayable move; ignore
      }
    }
    setThinking(false)
  }

  function onDrop(source: Square, target: Square) {
    if (boardLocked || gameRef.current.turn() !== playerColor) return false
    const handled = tryMove(source, target)
    if (handled) setMoveFrom(null)
    return handled
  }

  function onSquareClick(square: Square) {
    if (boardLocked || gameRef.current.turn() !== playerColor) return

    if (!moveFrom) {
      if (canSelect(square)) setMoveFrom(square)
      return
    }

    if (square === moveFrom) {
      setMoveFrom(null)
      return
    }

    if (canSelect(square)) {
      setMoveFrom(square)
      return
    }

    const handled = tryMove(moveFrom, square)
    setMoveFrom(handled ? null : moveFrom)
  }

  function undoMove() {
    if (thinking || starting || pendingPromotion) return
    const game = gameRef.current
    const undone = game.undo()
    if (!undone) return
    if (undone.color !== playerColor) game.undo()

    setFen(game.fen())
    setMoveFrom(null)
    setPendingPromotion(null)
    syncGameState()

    const hist = game.history({ verbose: true })
    const last = hist[hist.length - 1]
    setLastMove(last ? { from: last.from, to: last.to } : null)
  }

  function newGame(color: Color) {
    if (starting) return
    startingTimeouts.current.forEach((id) => window.clearTimeout(id))
    startingTimeouts.current = []

    setStarting(true)
    setMoveFrom(null)
    setGameOver(null)
    setPendingPromotion(null)
    setPlayerColor(color)

    const resetId = window.setTimeout(() => {
      gameRef.current = new Chess()
      setFen(gameRef.current.fen())
      setThinking(false)
      setInCheck(false)
      setLastMove(null)
      void maybeEngineMove(color)
    }, 300)

    const doneId = window.setTimeout(() => {
      setStarting(false)
    }, 700)

    startingTimeouts.current = [resetId, doneId]
  }

  const squareStyles = useMemo(() => {
    const styles: Record<string, CSSProperties> = {}

    if (lastMove) {
      styles[lastMove.from] = { background: 'rgba(250, 204, 21, 0.35)' }
      styles[lastMove.to] = { background: 'rgba(250, 204, 21, 0.35)' }
    }

    if (inCheck) {
      const kingSquare = findKingSquare(gameRef.current, gameRef.current.turn())
      if (kingSquare) {
        styles[kingSquare] = {
          ...styles[kingSquare],
          background: 'radial-gradient(circle, rgba(248, 113, 113, 0.75) 40%, rgba(248, 113, 113, 0.25) 70%)',
        }
      }
    }

    if (moveFrom) {
      styles[moveFrom] = { background: 'rgba(124, 158, 255, 0.45)' }
      for (const target of legalTargets) {
        const isCapture = !!gameRef.current.get(target)
        styles[target] = {
          background: isCapture
            ? 'radial-gradient(circle, transparent 58%, rgba(248, 113, 113, 0.55) 60%)'
            : 'radial-gradient(circle, rgba(124, 158, 255, 0.55) 22%, transparent 24%)',
        }
      }
    }

    return styles
  }, [moveFrom, legalTargets, lastMove, inCheck])

  const turn = gameRef.current.turn()
  const statusText = starting
    ? 'Starting new game…'
    : gameOver
      ? gameOver.subtitle
      : thinking
        ? 'Engine is thinking…'
        : turn === playerColor
          ? inCheck
            ? 'Your move — you are in check'
            : 'Your move'
          : 'Engine is thinking…'

  return (
    <div className="app">
      <div className="card">
        <header className="card-header">
          <h1>Chess</h1>
          <span className="subtitle">vs Stockfish</span>
          <button
            type="button"
            className="sound-toggle"
            onClick={() => setSoundEnabled((v) => !v)}
            aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
          >
            {soundEnabled ? '🔊' : '🔇'}
          </button>
        </header>

        <div className="controls">
          <div className="level-picker" role="group" aria-label="Difficulty">
            {(Object.keys(LEVEL_SETTINGS) as Level[]).map((key) => (
              <button
                key={key}
                type="button"
                className={`level-btn${level === key ? ' active' : ''}`}
                onClick={() => setLevel(key)}
              >
                {LEVEL_SETTINGS[key].label}
              </button>
            ))}
          </div>

          <div className="level-picker" role="group" aria-label="Play as">
            <button
              type="button"
              className={`level-btn${playerColor === 'w' ? ' active' : ''}`}
              onClick={() => newGame('w')}
              disabled={starting}
            >
              White
            </button>
            <button
              type="button"
              className={`level-btn${playerColor === 'b' ? ' active' : ''}`}
              onClick={() => newGame('b')}
              disabled={starting}
            >
              Black
            </button>
          </div>

          <button
            type="button"
            className="new-game-btn"
            onClick={() => newGame(playerColor)}
            disabled={starting}
          >
            New Game
          </button>
          <button
            type="button"
            className="new-game-btn"
            onClick={undoMove}
            disabled={thinking || starting || !!pendingPromotion || historySan.length === 0}
          >
            Undo
          </button>
        </div>

        <div className="game-layout">
          <div className="board-wrap" ref={boardWrapRef}>
            <Chessboard
              position={fen}
              onPieceDrop={onDrop}
              onSquareClick={onSquareClick}
              customSquareStyles={squareStyles}
              boardWidth={boardWidth}
              boardOrientation={playerColor === 'w' ? 'white' : 'black'}
              arePiecesDraggable={!boardLocked}
              customDarkSquareStyle={{ backgroundColor: '#7c8a6e' }}
              customLightSquareStyle={{ backgroundColor: '#eef0e6' }}
              customBoardStyle={{ borderRadius: '10px', boxShadow: '0 12px 32px rgba(0,0,0,0.35)' }}
            />

            {gameOver && !starting && (
              <div className="board-overlay">
                <div className="board-overlay-card">
                  <p className="result-title">{gameOver.title}</p>
                  <p className="result-subtitle">{gameOver.subtitle}</p>
                  <button type="button" className="new-game-btn" onClick={() => newGame(playerColor)}>
                    New Game
                  </button>
                </div>
              </div>
            )}

            {starting && (
              <div className="board-overlay">
                <div className="board-overlay-card">
                  <span className="spinner" aria-hidden="true" />
                  <p className="result-subtitle">Starting new game…</p>
                </div>
              </div>
            )}

            {pendingPromotion && (
              <div className="board-overlay" onClick={cancelPromotion}>
                <div className="board-overlay-card" onClick={(e) => e.stopPropagation()}>
                  <p className="result-subtitle">Promote to</p>
                  <div className="promotion-options">
                    {(['q', 'r', 'b', 'n'] as PromotionPiece[]).map((piece) => (
                      <button
                        key={piece}
                        type="button"
                        className="promotion-option"
                        onClick={() => selectPromotion(piece)}
                        aria-label={PROMOTION_NAMES[piece]}
                        title={PROMOTION_NAMES[piece]}
                      >
                        {PROMOTION_GLYPHS[pendingPromotion.color][piece]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="history-panel">
            <div className="history-header">Moves</div>
            <div className="history-list" ref={historyListRef}>
              {movePairs.length === 0 && <p className="history-empty">No moves yet</p>}
              {movePairs.map((pair, i) => (
                <div className="history-row" key={i}>
                  <span className="history-num">{i + 1}.</span>
                  <span className="history-move">{pair.white}</span>
                  <span className="history-move">{pair.black ?? ''}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className={`status${thinking ? ' status-thinking' : ''}${inCheck && !gameOver ? ' status-check' : ''}`}>
          <span className="status-dot" />
          {statusText}
        </div>
      </div>
    </div>
  )
}

export default App
