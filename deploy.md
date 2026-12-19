# Deploying Boxline to Vercel

Boxline is a static site: `npm run build` type-checks the code and writes plain HTML, JS
and CSS into `dist/`. There is no server, no database and no environment variables, so
Vercel only has to run the build and serve `dist/`. `vercel.json` in the repo root already
says so:

```json
{
  "framework": "vite",
  "buildCommand": "npm run build",
  "outputDirectory": "dist"
}
```

Use either of the two ways below. Option A is the one to keep: every push deploys by itself.

## Before you start

- A Vercel account (the free Hobby plan is enough) and a GitHub account.
- Node.js **20.19+ or 22.12+** locally (Vite 8 needs it). Check with `node -v`.
- Confirm the build passes locally. Vercel runs the same command, so a type error that fails
  here fails there too:

  ```sh
  npm install
  npm test
  npm run build
  ```

## Option A: GitHub + Vercel dashboard (recommended)

**1. Commit and push to GitHub.** The repo has `git init` done but no commits yet.

```sh
git add .
git commit -m "Boxline: first version"
```

Create an empty repository on GitHub (no README, no .gitignore), then:

```sh
git remote add origin git@github.com:<your-user>/boxline.git
git push -u origin main
```

`node_modules/` and `dist/` are in `.gitignore` and are not pushed; Vercel builds its own.

**2. Import the repo in Vercel.**

1. Go to [vercel.com/new](https://vercel.com/new) and pick **Import Git Repository**.
   Allow Vercel access to the repo if it asks.
2. Select the `boxline` repository.
3. On the configure screen, check that it shows:
   - **Framework Preset:** Vite
   - **Root Directory:** `./`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`

   These come from `vercel.json`. Leave **Environment Variables** empty.
4. Click **Deploy**. The first build takes about a minute.

**3. Open the site.** Vercel gives the project a production address like
`https://boxline-<something>.vercel.app`. Use this address every time (see
[Where your diagrams are stored](#where-your-diagrams-are-stored)).

**From now on:**

- A push to `main` deploys to production automatically.
- A push to any other branch, or a pull request, gets its own **preview** URL. Production
  does not change.

## Option B: Vercel CLI (no GitHub needed)

From the project folder:

```sh
npx vercel login           # once, opens the browser
npx vercel                 # first run links the folder to a new Vercel project, then deploys a preview
npx vercel --prod          # deploys to production
```

On the first `npx vercel`, accept the detected settings. They come from `vercel.json`.
The CLI uploads the source and builds it on Vercel, the same as Option A. Each later
`npx vercel --prod` redeploys. Nothing happens on its own: you run the command for every
release.

## After deploying: a 2-minute check

On the production URL:

1. Double-click the canvas: a box appears, ready for typing.
2. Drag from its edge into empty space and press `2`: a connected diamond appears.
3. Refresh the page: both are still there (localStorage works on the domain).
4. **Export PNG** downloads an image.
5. Toggle the theme, right-click a component, and check that the menu opens.

## Where your diagrams are stored

Diagrams live in the browser's **localStorage for that exact web address**. There is no
cloud copy. This has consequences:

- **Diagrams do not move between addresses.** Pages drawn on `localhost:5173` will not
  appear on the Vercel site, and pages drawn on one Vercel URL will not appear on another.
- **Use one fixed address.** Every preview deployment has its own URL, and so its own empty
  storage. Draw only on the production domain (`boxline-<something>.vercel.app`, or your
  custom domain).
- **Changing the domain later starts you empty.** If you add a custom domain after you have
  diagrams, the old ones stay on the old address. Export what you need as PNG first.
- **Different browsers and machines do not share diagrams**, and clearing site data
  deletes them. The PRD accepts this.

## Optional: a custom domain

In the Vercel project, open **Settings → Domains**, add your domain, and add the DNS
record Vercel shows (a CNAME for a subdomain such as `boxline.example.com`). HTTPS is set up
automatically. Decide on the domain **before** you rely on the site, because of the
storage note above.

## Rolling back

If a deploy breaks something, open **Deployments** in the Vercel project, pick the last
good deployment and choose **Instant Rollback** (or **Promote to Production**). Production
switches back in seconds. Stored diagrams are not affected, because they live in your
browser, not on Vercel.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Build fails with a TypeScript error | `npm run build` runs `tsc` before Vite. Run it locally, fix the error, push again. |
| Build fails with an `engines` or syntax error from Vite | Vercel's Node.js version is too old. Set it to 22.x or newer under **Settings → Build and Deployment → Node.js Version**, then redeploy. |
| Preview URL asks you to log in to Vercel | Vercel protects preview deployments by default (**Settings → Deployment Protection**). The production domain is public. |
| The site loads but your diagrams are gone | You are on a different address than before (a preview URL, another domain, or localhost). See [Where your diagrams are stored](#where-your-diagrams-are-stored). |
| "Not saved: browser storage is full" | localStorage for the domain is full (about 5 MB). Delete old pages from the sidebar. |
