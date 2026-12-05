import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

const STORAGE_KEY = 'basketball-subs-state'
const MAX_ON_COURT = 5
const defaultState = { players: [], gameSeconds: 0, isRunning: false }

// Timer callbacks only refresh the UI. Saved wall-clock time is authoritative.
function reconcileTime(state, now = Date.now()) {
  if (!state.isRunning || !Number.isFinite(state.lastUpdatedAt)) return state
  const elapsed = Math.max(0, now - state.lastUpdatedAt) / 1000
  return {
    ...state,
    lastUpdatedAt: now,
    gameSeconds: state.gameSeconds + elapsed,
    players: state.players.map((player) => ({
      ...player,
      totalSeconds: player.totalSeconds + (player.onCourt ? elapsed : 0),
    })),
  }
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
    if (!saved || !Array.isArray(saved.players)) return defaultState
    return reconcileTime({
      players: saved.players.map((player) => ({
        id: String(player.id), name: String(player.name),
        totalSeconds: Number(player.totalSeconds) || 0, onCourt: Boolean(player.onCourt),
      })),
      gameSeconds: Number(saved.gameSeconds) || 0,
      // Legacy saves have no timestamp: preserve their totals but start paused.
      isRunning: Boolean(saved.isRunning) && Number.isFinite(saved.lastUpdatedAt),
      lastUpdatedAt: Number.isFinite(saved.lastUpdatedAt) ? saved.lastUpdatedAt : null,
    })
  } catch { return defaultState }
}

function formatTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, '0')
  const seconds = Math.floor(totalSeconds % 60).toString().padStart(2, '0')
  return `${minutes}:${seconds}`
}

function App() {
  const [state, setRawState] = useState(loadState)

  const setState = useCallback((update) => {
    const now = Date.now()
    setRawState((previous) => {
      const current = reconcileTime(previous, now)
      const next = update(current)
      return { ...next, lastUpdatedAt: next.isRunning ? now : null }
    })
  }, [])
  const [playerName, setPlayerName] = useState('')
  const [benchSort, setBenchSort] = useState('desc')
  const [courtSort, setCourtSort] = useState('desc')
  const [incomingPlayerId, setIncomingPlayerId] = useState(null)


  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)) }, [state])

  useEffect(() => {
    if (!state.isRunning) return undefined
    const sync = () => setRawState((current) => reconcileTime(current))
    const interval = window.setInterval(sync, 250)
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('pageshow', sync)
    window.addEventListener('focus', sync)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('pageshow', sync)
      window.removeEventListener('focus', sync)
    }
  }, [state.isRunning])

  const benchPlayers = useMemo(() => sortPlayers(state.players.filter((player) => !player.onCourt), benchSort), [state.players, benchSort])
  const onCourtPlayers = useMemo(() => sortPlayers(state.players.filter((player) => player.onCourt), courtSort), [state.players, courtSort])

  function addPlayer(event) {
    event.preventDefault()
    const name = playerName.trim()
    if (!name) return
    setState((current) => ({ ...current, players: [...current.players, { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, name, totalSeconds: 0, onCourt: false }] }))
    setPlayerName('')
  }

  function updatePlayerName(id, name) {
    const nextName = name.trim()
    if (!nextName) return
    setState((current) => ({ ...current, players: current.players.map((player) => player.id === id ? { ...player, name: nextName } : player) }))
  }

  function requestSubOn(id) {
    if (onCourtPlayers.length >= MAX_ON_COURT) {
      setState((current) => current)
      setIncomingPlayerId(id)
    } else {
      setPlayerOnCourt(id, true)
    }
  }

  function swapPlayer(outgoingId) {
    setState((current) => {
      const incoming = current.players.find((player) => player.id === incomingPlayerId)
      const outgoing = current.players.find((player) => player.id === outgoingId)
      if (!incoming || incoming.onCourt || !outgoing?.onCourt) return current
      return {
        ...current,
        players: current.players.map((player) => {
          if (player.id === incoming.id) return { ...player, onCourt: true }
          if (player.id === outgoing.id) return { ...player, onCourt: false }
          return player
        }),
      }
    })
    setIncomingPlayerId(null)
  }

  function setPlayerOnCourt(id, onCourt) {
    setState((current) => {
      const count = current.players.filter((player) => player.onCourt).length
      if (onCourt && !current.players.find((player) => player.id === id)?.onCourt && count >= MAX_ON_COURT) return current
      return { ...current, players: current.players.map((player) => player.id === id ? { ...player, onCourt } : player) }
    })
  }


  function resetGame() {
    setIncomingPlayerId(null)
    setState((current) => ({ ...current, gameSeconds: 0, isRunning: false, players: current.players.map((player) => ({ ...player, totalSeconds: 0, onCourt: false })) }))
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <div><p className="eyebrow">GAME DAY TOOL</p><h1>Basketball subs</h1><p className="subtitle">Keep every rotation fair, visible, and easy to manage.</p></div>
        <div className="timer-card" aria-label="game timer"><span className="timer-label">GAME CLOCK</span><strong>{formatTime(state.gameSeconds)}</strong><div className="timer-actions"><button className="primary-button" type="button" onClick={() => setState((current) => ({ ...current, isRunning: !current.isRunning }))}>{state.isRunning ? 'Stop game' : 'Start game'}</button><button className="secondary-button" type="button" onClick={resetGame}>Reset</button></div></div>
      </header>

      <form className="add-player-form" onSubmit={addPlayer}>
        <input aria-label="Player name" placeholder="Player name" value={playerName} onChange={(event) => setPlayerName(event.target.value)} />
        <button className="primary-button" type="submit">Add player</button>
      </form>
      <section className="workspace">
        <section className="panel" aria-labelledby="bench-heading">
          <div className="panel-heading">
            <div><p className="eyebrow">READY TO PLAY</p><h2 id="bench-heading">Bench <span className="count-badge">{benchPlayers.length}</span></h2></div>
            <SortButton list="bench" direction={benchSort} onClick={() => setBenchSort((value) => value === 'desc' ? 'asc' : 'desc')} />
          </div>
          {benchPlayers.length === 0 && <p className="empty-state">No players on the bench.</p>}
          <ul className="player-list" aria-label="Bench players">
            {benchPlayers.map((player) => <PlayerCard key={player.id} player={player} onToggle={() => requestSubOn(player.id)} onRename={updatePlayerName} onRemove={(id) => setState((current) => ({ ...current, players: current.players.filter((item) => item.id !== id) }))} />)}
          </ul>
          {onCourtPlayers.length >= MAX_ON_COURT && <p className="helper-text">Court full — tap Sub on to choose a player to swap off.</p>}
        </section>
        <section className="panel" aria-labelledby="court-heading">
          <div className="panel-heading">
            <div><p className="eyebrow">IN THE GAME</p><h2 id="court-heading">Court <span className="count-badge">{onCourtPlayers.length} / {MAX_ON_COURT}</span></h2></div>
            <SortButton list="court" direction={courtSort} onClick={() => setCourtSort((value) => value === 'desc' ? 'asc' : 'desc')} />
          </div>
          <ul className="player-list" aria-label="Court players">
            {onCourtPlayers.map((player) => <PlayerCard key={player.id} player={player} onToggle={() => setPlayerOnCourt(player.id, false)} onRename={updatePlayerName} />)}
            {Array.from({ length: Math.max(0, MAX_ON_COURT - onCourtPlayers.length) }, (_, index) => <li className="empty-slot" key={`empty-${index}`}>Empty court slot <span>Use Sub on to fill this spot</span></li>)}
          </ul>
        </section>
      </section>
      {incomingPlayerId && <SwapDialog
        incoming={state.players.find((player) => player.id === incomingPlayerId)}
        candidates={sortPlayers(onCourtPlayers, 'desc').slice(0, 2)}
        onSelect={swapPlayer}
        onClose={() => setIncomingPlayerId(null)}
      />}
    </main>
  )
}

function SwapDialog({ incoming, candidates, onSelect, onClose }) {
  const dialogRef = useRef(null)
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal()
      else dialog.setAttribute('open', '')
    }
  }, [])
  return (
    <dialog className="swap-dialog" ref={dialogRef} aria-labelledby="swap-title" aria-describedby="swap-description" onCancel={onClose}>
      <p className="eyebrow">COURT FULL</p>
      <h2 id="swap-title">Sub on {incoming?.name}</h2>
      <p id="swap-description">Choose a player to swap off. These two have the most total court time.</p>
      <div className="swap-options">
        {candidates.map((player) => <button key={player.id} type="button" className="swap-option" aria-label={`Swap off ${player.name}`} onClick={() => onSelect(player.id)}>
          <span>{player.name}</span><strong>{formatTime(player.totalSeconds)}</strong><span>Swap off</span>
        </button>)}
      </div>
      <button className="secondary-button" type="button" onClick={onClose}>Cancel</button>
    </dialog>
  )
}

function sortPlayers(players, direction) {
  return [...players].sort((a, b) => {
    const difference = a.totalSeconds - b.totalSeconds
    return difference !== 0 ? (direction === 'asc' ? difference : -difference) : a.name.localeCompare(b.name)
  })
}

function SortButton({ list, direction, onClick }) {
  return <button className="sort-button" type="button" aria-label={`Sort ${list} ${direction === 'desc' ? 'ascending' : 'descending'}`} onClick={onClick}>{direction === 'desc' ? '↓ Most time' : '↑ Least time'}</button>
}

function PlayerCard({ player, disabled = false, onToggle, onRename, onRemove }) {
  return (
    <li className="player-card" data-testid={`${player.onCourt ? 'on-court' : 'bench'}-${player.name}`}>
      <span className="avatar">{player.name.slice(0, 1).toUpperCase()}</span>
      <div className="player-details">
        <input aria-label={`Rename ${player.name}`} value={player.name} onChange={(event) => onRename(player.id, event.target.value)} />
        <span className="player-time-label">Time on court <strong data-testid={`time-${player.name}`}>{formatTime(player.totalSeconds)}</strong></span>
      </div>
      <button className="sub-button" type="button" disabled={disabled} aria-label={`Sub ${player.name} ${player.onCourt ? 'off' : 'on'}`} onClick={onToggle}>{player.onCourt ? 'Sub off' : 'Sub on'}</button>
      {onRemove && <button type="button" className="icon-button" aria-label={`Remove ${player.name}`} onClick={() => onRemove(player.id)}>×</button>}
    </li>
  )
}

export default App
