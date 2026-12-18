# A.P.O.C. Scavengers

The digital version of the board game. Play it at https://apoc-scavengers.okeniasinko.workers.dev

![The game](docs/game.jpg)

## Start on your computer

You need [Node.js](https://nodejs.org) 22 or newer and [Git](https://git-scm.com).

```
git clone <the address from the green Code button>
cd APOCcc
npm install
npm start
```

Then open http://localhost:5188. Stop it with Ctrl+C. After changing a file, stop it, run `npm start` again and refresh the page.

| Command | What it does |
|---|---|
| `npm start` | Builds the game and runs it, for play on one device |
| `npm run online` | The same with online rooms, at http://localhost:8787 |
| `npm test` | Lets the computer play 120 matches and checks that the rules hold |
| `npm run deploy` | Updates the public website. Only the owner of the Cloudflare account can do this |

## Editing at the same time

Everyone works on their own copy (a branch), and GitHub combines the changes.

1. Get the newest version: `git switch main`, then `git pull`
2. Start a branch: `git switch -c my-change`
3. Change something, try it with `npm start`, and run `npm test`
4. Save and send it: `git add .`, then `git commit -m "What I changed"`, then `git push -u origin my-change`
5. Open a pull request on GitHub. Someone else looks at it and presses **Merge**

Small, frequent changes combine easily. Tell each other which file you are working on: many lines here are long, so two people editing the same file will often have to sort out a conflict by hand.

Merging does not update the public website. That happens when the owner runs `npm run deploy`. Avoid doing it while people are playing, because they will have to refresh.

## Where things are

| File | What is in it |
|---|---|
| `src/data.js` | Factions, cards, events and their texts |
| `src/board.js` | The map: tiles, paths, shops, tunnels |
| `src/engine.js` | The rules |
| `src/ai.js` | How the computer plays |
| `src/ui.js`, `src/style.css`, `src/index.html` | Screens, buttons and the hand of cards |
| `src/world.js` | The 3D board, camera and movement |
| `src/floor.js`, `src/flora.js`, `src/glow.js`, `src/paint.js`, `src/railgun.js` | How the wasteland and the railgun look |
| `src/scenes.js`, `src/cards.js`, `src/action.js` | Card pictures and action scenes |
| `src/audio.js` | Sounds |
| `src/online.js`, `server/worker.js` | Online rooms |
| `assets/` | Logo, pictures and 3D models |

**One rule for `engine.js` and `ai.js`:** use only `g.rng()` for chance, never `Math.random()`. Online, every phone works out the match by itself, so any other chance would make them disagree.
