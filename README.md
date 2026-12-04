# Basketball subs

React + Vite basketball rotation tracker. Uses browser localStorage; no server account required.

## Run

```sh
npm ci
npm run dev
```

## Verify and build

```sh
npm test
npm run lint
npm run build
```

Deploy the generated `dist` directory using a static web host.

## Timer and background behavior

- Start game counts elapsed real time for the game and players currently on court.
- Stop game pauses both. Sub on/off settles elapsed time before changing the lineup.
- The clock uses saved timestamps, not the number of timer callbacks. If the browser suspends the page while switching apps or locking the phone, elapsed time is included when the page resumes.
- A running game also resumes and catches up after reloading/reopening on the same browser and site, provided localStorage remains available. A stopped game stays stopped.
- The interface cannot keep visibly updating while the browser suspends it; it catches up on return. This is not an always-running background service.
- Stop the game explicitly at breaks or when finished. Leaving the page does not pause it.
- Uses the device clock. Manual clock changes can affect recorded time. Use one tab for a game; concurrent tabs are not synchronized.
- Existing saves from older versions retain their totals and roster but load paused, since they did not save timestamps.

## iPhone smoke test

1. Add two players and sub one on. Start game.
2. Lock the phone or switch apps for about a minute.
3. Return: game time and the on-court player's time should include that minute; the benched player's time should not.
4. Stop game, lock again, and return: no additional time should accrue.
5. Start game and reload: it should remain running and preserve elapsed time.
