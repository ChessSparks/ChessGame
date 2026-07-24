export class Engine {
  private worker: Worker
  private ready: Promise<void>

  constructor() {
    this.worker = new Worker('/stockfish/stockfish-nnue-16-single.js')
    this.ready = new Promise((resolve) => {
      const onMessage = (e: MessageEvent<string>) => {
        if (e.data === 'uciok') {
          this.worker.postMessage('isready')
        } else if (e.data === 'readyok') {
          this.worker.removeEventListener('message', onMessage)
          resolve()
        }
      }
      this.worker.addEventListener('message', onMessage)
      this.worker.postMessage('uci')
    })
  }

  setSkillLevel(level: number) {
    this.worker.postMessage(`setoption name Skill Level value ${level}`)
  }

  async getBestMove(fen: string, depth: number): Promise<string | null> {
    await this.ready
    return new Promise((resolve) => {
      const onMessage = (e: MessageEvent<string>) => {
        if (typeof e.data === 'string' && e.data.startsWith('bestmove')) {
          this.worker.removeEventListener('message', onMessage)
          const move = e.data.split(' ')[1]
          resolve(move === '(none)' ? null : move)
        }
      }
      this.worker.addEventListener('message', onMessage)
      this.worker.postMessage(`position fen ${fen}`)
      this.worker.postMessage(`go depth ${depth}`)
    })
  }

  terminate() {
    this.worker.terminate()
  }
}
