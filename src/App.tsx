import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Chess } from 'chess.js'
import type { Square } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import { Engine } from './engine'

type Level = 'easy' | 'medium' | 'hard'

type GameOverInfo = {
  title: string
  subtitle: string
}

const LEVEL_SETTINGS: Record<Level, { depth: number; skill: number; label: string }> = {
  easy: { depth: 4, skill: 2, label: 'Easy' },
  medium: { depth: 8, skill: 10, label: 'Medium' },
  hard: { depth: 14, skill: 20, label: 'Hard' },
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

function App() {
  const gameRef = useRef(new Chess())
  const engineRef = useRef<Engine | null>(null)
  const boardWrapRef = useRef<HTMLDivElement>(null)
  const startingTimeouts = useRef<number[]>([])

  const [fen, setFen] = useState(gameRef.current.fen())
  const [thinking, setThinking] = useState(false)
  const [level, setLevel] = useState<Level>('medium')
  const [gameOver, setGameOver] = useState<GameOverInfo | null>(null)
  const [boardWidth, setBoardWidth] = useState(480)
  const [inCheck, setInCheck] = useState(false)
  const [starting, setStarting] = useState(false)
  const [moveFrom, setMoveFrom] = useState<Square | null>(null)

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

  const legalTargets = useMemo(() => {
    if (!moveFrom) return []
    return gameRef.current.moves({ square: moveFrom, verbose: true }).map((m) => m.to)
  }, [moveFrom, fen])

  function syncGameState() {
    const game = gameRef.current
    setGameOver(getGameOverInfo(game))
    setInCheck(game.isCheck())
  }

  function canSelect(square: Square) {
    const game = gameRef.current
    const piece = game.get(square)
    return !!piece && piece.color === game.turn()
  }

  function applyMove(from: Square, to: Square) {
    const game = gameRef.current
    try {
      const move = game.move({ from, to, promotion: 'q' })
      if (!move) return false
    } catch {
      return false
    }
    setFen(game.fen())
    syncGameState()
    void maybeEngineMove()
    return true
  }

  async function maybeEngineMove() {
    const game = gameRef.current
    const engine = engineRef.current
    if (!engine || game.isGameOver() || game.turn() !== 'b') return

    setThinking(true)
    const { depth, skill } = LEVEL_SETTINGS[level]
    engine.setSkillLevel(skill)
    const best = await engine.getBestMove(game.fen(), depth)
    if (best) {
      game.move({
        from: best.slice(0, 2) as Square,
        to: best.slice(2, 4) as Square,
        promotion: best.slice(4) || undefined,
      })
      setFen(game.fen())
    }
    setThinking(false)
    syncGameState()
  }

  function onDrop(source: Square, target: Square) {
    if (thinking || gameOver || starting || gameRef.current.turn() !== 'w') return false
    const moved = applyMove(source, target)
    if (moved) setMoveFrom(null)
    return moved
  }

  function onSquareClick(square: Square) {
    if (thinking || gameOver || starting || gameRef.current.turn() !== 'w') return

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

    const moved = applyMove(moveFrom, square)
    setMoveFrom(moved ? null : moveFrom)
  }

  function newGame() {
    if (starting) return
    startingTimeouts.current.forEach((id) => window.clearTimeout(id))
    startingTimeouts.current = []

    setStarting(true)
    setMoveFrom(null)
    setGameOver(null)

    const resetId = window.setTimeout(() => {
      gameRef.current = new Chess()
      setFen(gameRef.current.fen())
      setThinking(false)
      setInCheck(false)
    }, 300)

    const doneId = window.setTimeout(() => {
      setStarting(false)
    }, 700)

    startingTimeouts.current = [resetId, doneId]
  }

  const squareStyles = useMemo(() => {
    const styles: Record<string, CSSProperties> = {}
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
  }, [moveFrom, legalTargets])

  const turn = gameRef.current.turn()
  const statusText = starting
    ? 'Starting new game…'
    : gameOver
      ? gameOver.subtitle
      : thinking
        ? 'Engine is thinking…'
        : turn === 'w'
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
          <button type="button" className="new-game-btn" onClick={newGame} disabled={starting}>
            New Game
          </button>
        </div>

        <div className="board-wrap" ref={boardWrapRef}>
          <Chessboard
            position={fen}
            onPieceDrop={onDrop}
            onSquareClick={onSquareClick}
            customSquareStyles={squareStyles}
            boardWidth={boardWidth}
            arePiecesDraggable={!thinking && !gameOver && !starting}
            customDarkSquareStyle={{ backgroundColor: '#7c8a6e' }}
            customLightSquareStyle={{ backgroundColor: '#eef0e6' }}
            customBoardStyle={{ borderRadius: '10px', boxShadow: '0 12px 32px rgba(0,0,0,0.35)' }}
          />

          {gameOver && !starting && (
            <div className="board-overlay">
              <div className="board-overlay-card">
                <p className="result-title">{gameOver.title}</p>
                <p className="result-subtitle">{gameOver.subtitle}</p>
                <button type="button" className="new-game-btn" onClick={newGame}>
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
