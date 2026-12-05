import { act, fireEvent, render, screen, cleanup, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

afterEach(() => cleanup())

beforeEach(() => {
  localStorage.clear()
  vi.useRealTimers()
})

describe('Basketball subs tracker', () => {
  it('shows only bench and court lists with five fixed court slots and times on every card', () => {
    localStorage.setItem('basketball-subs-state', JSON.stringify({
      players: [
        { id: '1', name: 'Ava', totalSeconds: 30, onCourt: false },
        { id: '2', name: 'Bea', totalSeconds: 90, onCourt: true },
        { id: '3', name: 'Cal', totalSeconds: 60, onCourt: true },
      ], gameSeconds: 90, isRunning: false,
    }))
    render(<App />)
    expect(screen.getAllByRole('list')).toHaveLength(2)
    const bench = screen.getByRole('list', { name: 'Bench players' })
    const court = screen.getByRole('list', { name: 'Court players' })
    expect(within(bench).getAllByRole('listitem')).toHaveLength(1)
    expect(within(court).getAllByRole('listitem')).toHaveLength(5)
    expect(within(bench).getByTestId('time-Ava')).toHaveTextContent('00:30')
    expect(within(court).getByTestId('time-Bea')).toHaveTextContent('01:30')
    expect(within(court).getByTestId('time-Cal')).toHaveTextContent('01:00')
    expect(screen.getByTestId('on-court-Bea').className).toBe(screen.getByTestId('bench-Ava').className)
    expect(screen.queryByLabelText('Basketball court')).not.toBeInTheDocument()
    expect(screen.queryByText('ROTATION REPORT')).not.toBeInTheDocument()
    const courtNames = () => within(court).getAllByRole('textbox').map((input) => input.value)
    expect(courtNames()).toEqual(['Bea', 'Cal'])
    fireEvent.click(screen.getByRole('button', { name: /sort court ascending/i }))
    expect(courtNames()).toEqual(['Cal', 'Bea'])
    expect(screen.getByRole('button', { name: /sort bench ascending/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /sort court descending/i }))
    expect(courtNames()).toEqual(['Bea', 'Cal'])
    fireEvent.click(screen.getByRole('button', { name: /sub cal off/i }))
    expect(within(court).getAllByRole('listitem')).toHaveLength(5)
    expect(within(bench).getByTestId('time-Cal')).toHaveTextContent('01:00')
  })

  it('keeps exactly five slots and offers the top two players when full', () => {
    localStorage.setItem('basketball-subs-state', JSON.stringify({
      players: Array.from({ length: 6 }, (_, index) => ({
        id: String(index), name: `Player ${index}`, totalSeconds: index * 10, onCourt: index < 5,
      })), gameSeconds: 60, isRunning: false,
    }))
    render(<App />)
    const court = screen.getByRole('list', { name: 'Court players' })
    expect(within(court).getAllByRole('listitem')).toHaveLength(5)
    expect(screen.getByRole('button', { name: 'Sub Player 5 on' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Sub Player 5 on' }))
    const chooser = screen.getByRole('dialog', { name: 'Sub on Player 5' })
    const choices = within(chooser).getAllByRole('button', { name: /Swap off/ })
    expect(choices.map((button) => button.getAttribute('aria-label'))).toEqual(['Swap off Player 4', 'Swap off Player 3'])
    fireEvent.click(within(chooser).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sub Player 0 off' }))
    expect(screen.getByRole('button', { name: 'Sub Player 5 on' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Sub Player 5 on' }))
    expect(within(court).getAllByRole('listitem')).toHaveLength(5)
    expect(within(court).getByTestId('time-Player 5')).toHaveTextContent('00:50')
    const stored = JSON.parse(localStorage.getItem('basketball-subs-state'))
    expect(stored.players.filter((player) => player.onCourt)).toHaveLength(5)
  })

  it.each([false, true])('swaps atomically and preserves timing with running=%s', (running) => {
    vi.useFakeTimers()
    vi.setSystemTime(100000)
    localStorage.setItem('basketball-subs-state', JSON.stringify({
      players: Array.from({ length: 6 }, (_, index) => ({
        id: String(index), name: `Player ${index}`, totalSeconds: index * 10, onCourt: index < 5,
      })), gameSeconds: 60, isRunning: false,
    }))
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /sort court ascending/i }))
    if (running) fireEvent.click(screen.getByRole('button', { name: /start game/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Sub Player 5 on' }))
    const chooser = screen.getByRole('dialog')
    expect(within(chooser).getAllByRole('button', { name: /Swap off/ }).map((button) => button.getAttribute('aria-label'))).toEqual(['Swap off Player 4', 'Swap off Player 3'])
    act(() => vi.advanceTimersByTime(3000))
    fireEvent.click(within(chooser).getByRole('button', { name: 'Swap off Player 4' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByTestId('on-court-Player 5')).toBeInTheDocument()
    expect(screen.getByTestId('bench-Player 4')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(2000))
    expect(screen.getByTestId('time-Player 5')).toHaveTextContent(running ? '00:52' : '00:50')
    expect(screen.getByTestId('time-Player 4')).toHaveTextContent(running ? '00:43' : '00:40')
    const stored = JSON.parse(localStorage.getItem('basketball-subs-state'))
    expect(stored.players.filter((player) => player.onCourt)).toHaveLength(5)
    expect(stored.isRunning).toBe(running)
    cleanup()
    render(<App />)
    expect(screen.getByTestId('on-court-Player 5')).toBeInTheDocument()
    expect(screen.getByTestId('bench-Player 4')).toBeInTheDocument()
  })

  it('catches up game and player times after suspended callbacks, including on stop', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-21T00:00:00Z'))
    render(<App />)
    fireEvent.change(screen.getByPlaceholderText(/player name/i), { target: { value: 'Jordan' } })
    fireEvent.click(screen.getByRole('button', { name: /add player/i }))
    fireEvent.click(screen.getByRole('button', { name: /sub jordan on/i }))
    fireEvent.click(screen.getByRole('button', { name: /start game/i }))
    // Jump the wall clock without running any scheduled callbacks.
    vi.setSystemTime(new Date('2026-11-21T00:02:00Z'))
    fireEvent(document, new Event('visibilitychange'))
    expect(screen.getByLabelText('game timer')).toHaveTextContent('02:00')
    expect(screen.getByTestId('time-Jordan')).toHaveTextContent('02:00')
    vi.setSystemTime(new Date('2026-11-21T00:02:30Z'))
    fireEvent.click(screen.getByRole('button', { name: /stop game/i }))
    expect(screen.getByTestId('time-Jordan')).toHaveTextContent('02:30')
    act(() => vi.advanceTimersByTime(60000))
    expect(screen.getByTestId('time-Jordan')).toHaveTextContent('02:30')
  })

  it('restores a running game after reload and does not credit bench players', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-21T00:00:00Z'))
    render(<App />)
    for (const name of ['Jordan', 'Casey']) {
      fireEvent.change(screen.getByPlaceholderText(/player name/i), { target: { value: name } })
      fireEvent.click(screen.getByRole('button', { name: /add player/i }))
    }
    fireEvent.click(screen.getByRole('button', { name: /sub jordan on/i }))
    fireEvent.click(screen.getByRole('button', { name: /start game/i }))
    cleanup()
    vi.setSystemTime(new Date('2026-11-21T00:03:00Z'))
    render(<App />)
    expect(screen.getByRole('button', { name: /stop game/i })).toBeInTheDocument()
    expect(screen.getByTestId('time-Jordan')).toHaveTextContent('03:00')
    expect(screen.getByTestId('time-Casey')).toHaveTextContent('00:00')
    expect(screen.getByLabelText('game timer')).toHaveTextContent('03:00')
    fireEvent(window, new Event('pageshow'))
    fireEvent(window, new Event('focus'))
    expect(screen.getByTestId('time-Jordan')).toHaveTextContent('03:00')
    fireEvent.click(screen.getByRole('button', { name: /sub jordan off/i }))
    act(() => vi.advanceTimersByTime(10000))
    expect(screen.getByTestId('time-Jordan')).toHaveTextContent('03:00')
  })

  it('preserves fractional time across substitutions and excludes paused time after reload', () => {
    vi.useFakeTimers()
    vi.setSystemTime(100000)
    render(<App />)
    fireEvent.change(screen.getByPlaceholderText(/player name/i), { target: { value: 'Jordan' } })
    fireEvent.click(screen.getByRole('button', { name: /add player/i }))
    fireEvent.click(screen.getByRole('button', { name: /sub jordan on/i }))
    fireEvent.click(screen.getByRole('button', { name: /start game/i }))
    vi.setSystemTime(100600)
    fireEvent.click(screen.getByRole('button', { name: /sub jordan off/i }))
    vi.setSystemTime(101000)
    fireEvent.click(screen.getByRole('button', { name: /sub jordan on/i }))
    vi.setSystemTime(101600)
    fireEvent.click(screen.getByRole('button', { name: /stop game/i }))
    expect(screen.getByTestId('time-Jordan')).toHaveTextContent('00:01')
    cleanup()
    vi.setSystemTime(200000)
    render(<App />)
    expect(screen.getByTestId('time-Jordan')).toHaveTextContent('00:01')
    expect(screen.getByRole('button', { name: /start game/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /start game/i }))
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.getByTestId('time-Jordan')).toHaveTextContent('00:02')
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    act(() => vi.advanceTimersByTime(5000))
    expect(screen.getByTestId('time-Jordan')).toHaveTextContent('00:00')
  })

  it('uses a Sub on button to put a bench player on court', () => {
    render(<App />)
    fireEvent.change(screen.getByPlaceholderText(/player name/i), { target: { value: 'Jordan' } })
    fireEvent.click(screen.getByRole('button', { name: /add player/i }))

    fireEvent.click(screen.getByRole('button', { name: /sub jordan on/i }))

    expect(screen.getByTestId('on-court-Jordan')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /sub jordan off/i })).toBeInTheDocument()
  })

  it('uses a Sub off button to return an on-court player to the bench', () => {
    localStorage.setItem('basketball-subs-state', JSON.stringify({
      players: [{ id: '1', name: 'Jordan', totalSeconds: 30, onCourt: true }],
      gameSeconds: 30,
      isRunning: false,
    }))
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: /sub jordan off/i }))

    expect(screen.getByTestId('bench-Jordan')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /sub jordan on/i })).toBeInTheDocument()
  })

  it('only adds player time while the game timer is running', () => {
    vi.useFakeTimers()
    render(<App />)
    fireEvent.change(screen.getByPlaceholderText(/player name/i), { target: { value: 'Jordan' } })
    fireEvent.click(screen.getByRole('button', { name: /add player/i }))
    fireEvent.click(screen.getByRole('button', { name: /sub jordan on/i }))

    act(() => vi.advanceTimersByTime(3000))
    expect(screen.getByTestId('time-Jordan')).toHaveTextContent('00:00')

    fireEvent.click(screen.getByRole('button', { name: /start game/i }))
    act(() => vi.advanceTimersByTime(5000))
    expect(screen.getByTestId('time-Jordan')).toHaveTextContent('00:05')

    fireEvent.click(screen.getByRole('button', { name: /stop game/i }))
    act(() => vi.advanceTimersByTime(5000))
    expect(screen.getByTestId('time-Jordan')).toHaveTextContent('00:05')
  })

  it('sorts the player list by court time in both directions', () => {
    localStorage.setItem('basketball-subs-state', JSON.stringify({
      players: [
        { id: '1', name: 'Ava', totalSeconds: 30, onCourt: false },
        { id: '2', name: 'Bea', totalSeconds: 90, onCourt: false },
        { id: '3', name: 'Cal', totalSeconds: 60, onCourt: false },
      ], gameSeconds: 90, isRunning: false,
    }))
    render(<App />)

    const names = () => within(screen.getByRole('list', { name: 'Bench players' })).getAllByRole('textbox').map((input) => input.value)
    expect(names()).toEqual(['Bea', 'Cal', 'Ava'])
    fireEvent.click(screen.getByRole('button', { name: /sort bench ascending/i }))
    expect(names()).toEqual(['Ava', 'Cal', 'Bea'])
  })

  it('persists the game state in local storage', () => {
    render(<App />)
    fireEvent.change(screen.getByPlaceholderText(/player name/i), { target: { value: 'Jordan' } })
    fireEvent.click(screen.getByRole('button', { name: /add player/i }))

    const stored = JSON.parse(localStorage.getItem('basketball-subs-state'))
    expect(stored.players[0].name).toBe('Jordan')
  })
})
