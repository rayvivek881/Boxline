# Boxline

A browser diagram tool for drawing HLD diagrams and table schemas live during interviews.
Crisp black-on-white vector shapes, and as few clicks as possible between thinking of a box
and having it on screen. Single user, no server: everything is kept in the browser's
localStorage.

## Run

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests
npm run build      # type-check + production build into dist/
```

## Deploy to Vercel

It is a static site. Push the repo to GitHub and import it in Vercel. `vercel.json` already
sets the build command and the `dist` output folder, so no other settings are needed.
From the CLI instead: `npx vercel` for a preview, `npx vercel --prod` for production.
Step-by-step instructions, and where diagrams are stored after deploying: [deploy.md](deploy.md).

## Using it

| Action | How |
| --- | --- |
| New component | Double-click empty canvas (makes the active tool's shape, ready for typing) |
| Pick shape | `1` box · `2` diamond · `3` ellipse · `4` table. With a component selected, switches its type |
| Connect | Hover a component, press on a side, drag, release on another component |
| Connect to something new | Drag from a side to empty canvas, then press `1`–`4`, or just start typing for a box |
| Edit text | Double-click a component, or select it and press `Enter`. `Enter` commits, `Shift+Enter` new line, `Esc` cancels |
| Arrow label | Double-click the arrow |
| Re-attach an arrow | Select it and drag an end handle |
| Table | `Tab` walks title → cells; `Tab` in the last cell adds a row. Hover the right/bottom edge for `+` column/row |
| Resize | Drag a corner handle. `Shift` keeps it square: an ellipse becomes a circle |
| Delete | `Delete` / `Backspace`, or right-click → **Delete**. Deleting a component deletes every arrow into or out of it |
| Right-click menu | On a component: Edit text, Change to (box/diamond/ellipse/table), Delete. On an arrow: Edit label, Reverse direction, Delete. `Ctrl`+click works on a Mac. While open: `1`–`4`, `⌫`, `Enter`, `Esc` |
| Undo | `Ctrl+Z` / `⌘Z`. 10 steps per page (`UNDO_DEPTH` in `src/model/constants.ts`), no redo |
| Pan / zoom | Drag empty canvas, `Space`+drag, or scroll · `Ctrl`/`⌘`+scroll or pinch to zoom |
| Pages | Left sidebar: `+` new, click to open, double-click to rename, `×` to delete, `«` to hide |
| Export | **Export PNG** in the toolbar: the whole diagram (not just what is on screen) at 3× resolution, in the current theme, named after the page |
| Theme | Moon/sun button in the toolbar. Follows the system setting until you pick one |

## Layout

- `src/model`: the data model, geometry (endpoints, side detection, orthogonal routing) and
  pure page operations. Endpoints are stored as component + side + fraction, never as
  coordinates, so arrows stay attached through every move and resize.
- `src/store`: Zustand store, undo stacks, debounced localStorage persistence
  (`boxline:pages` index plus one `boxline:page:<id>` key per page).
- `src/canvas`: the SVG canvas and its interactions.
- `src/sidebar`: the page list.
# Boxline
