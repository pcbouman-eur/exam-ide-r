# Exam IDE for R

An environment for R exams, practice and course work that runs entirely in the student's
browser. It looks and works much like a desktop R editor, but students do not have to install
anything, and there is no server that runs R or stores their work: the app is a static website
built on [webR](https://docs.r-wasm.org/webr/latest/).

* **Teachers** make a handout with the exam files and get a link for students.
* **Students** open the link, provide the handout, do their work in R, and download a zip to
  hand in.
* **Without an exam link**, it is a general R environment for courses.

## Try it

The first visit takes longer, because R and the packages have to be downloaded.

| Link | What you see |
| --- | --- |
| [Normal use](https://exam-ide-r.eur-exams-cdn.workers.dev/) | The R environment with a sample course project |
| [Teacher mode](https://exam-ide-r.eur-exams-cdn.workers.dev/#teacher=true) | The same, with the **Create exam handout** button |
| [Example exam](https://exam-ide-r.eur-exams-cdn.workers.dev/?packages=ggplot2#exam=example) | What a student sees. Use the [sample files](https://exam-ide-r.eur-exams-cdn.workers.dev/files.zip) as the handout |

This is a prototype for demonstration, so do not keep your only copy of any work there.

## Contents

**For teachers:** [Exams](#exams) · [Exam security](#exam-security) · [What students keep](#what-students-keep-and-the-reset-button) · [Course setup](#course-setup-configjson) · [Known limitations](#known-limitations)

**For administrators and developers:** [Building](#building) · [Web server configuration](#web-server-configuration) · [Deploying to Cloudflare](#deploying-to-cloudflare) · [License and publishing](#license-and-publishing) · [Roadmap](ROADMAP.md)

## Overview

Panes (resizable, layout remembered):

| Pane | What it does |
| --- | --- |
| **Editor** (Monaco) | Tabs, R syntax highlighting, R-aware autocompletion, autosave. `Ctrl+Enter` runs the line/selection (multi-line statements are detected), `Ctrl+Shift+Enter` runs everything, `Ctrl+Shift+S` sources the file, `Alt+-` inserts `<-`. Markdown (`.md`) files have a Preview/Source toggle. |
| **Console** (xterm.js) | R prompt with history (↑/↓), Tab completion, continuation prompts (`+`), multi-line paste, `Esc`/`Ctrl+C` to cancel or interrupt. |
| **Environment / History** | Objects in the global environment grouped like RStudio. Click a data frame (or call `View(df)`) to open the data viewer. |
| **Files / Plots / Packages / Help** | Browse, upload (drag and drop), download (also the whole folder as `.zip`), copy, rename and delete files. Import data files with one click. Plots keep their history and can be downloaded as PNG. Help shows `?topic`. |

# For teachers

## Exams

The app works next to an exam system in which students can download and upload files (such as
Ans). Questions and answers stay in the exam system; the app provides R.

### Making a handout

1. Open the app with `#teacher=true` after the address, for example
   `https://exam-ide.example.org/#teacher=true`.
   When teacher mode starts, you can begin with a small demo exam, with an empty project,
   or continue with the project you had.
2. Put the exam files (scripts, data) in a project. Files that only you need, such as model
   solutions, can be there too: leave them out of the handout in the next step.
3. Click **Create exam handout**, enter a name, and choose the files, the packages and
   [settings](#settings-in-the-handout).
4. Use **Preview as student** to check what students will see. This opens the handout in a new
   tab, as a temporary project that is separate from your own.
5. **Create and download** gives you the zip and the matching link. Put both in the exam system.

Good to know:

* Files whose name suggests solutions, and hidden files, are not selected at first. Solutions
  *inside* a file are not recognised, so check the files in the preview.
* The link belongs to that exact zip. After a change, replace both.
* The link uses the address of the site you are on, so make the handout on the site that is
  used for the exam.
* **Only list these** limits the list in the Packages pane. It does not change the start-up
  time, and students can still load other packages from the site.

### Settings in the handout

The dialog stores these in the zip, in `exam.json`. Do not write that file by hand. The app
does not show it to students, and it is not part of what they hand in.

* **Packages in the Packages pane:** all of the site's, or a selection.
* **Load at start-up:** packages that are ready as if `library()` had been typed.
* **read-only** (per file): students can open the file but not change, rename or delete it.
  R refuses to write to it, and if R code deletes or replaces it, the original is put back
  after the command, with a message in the console. To work with a changed version, students
  can use **Make a copy** in the Files pane.

These settings go before `config.json` and the link. Read-only guards against accidents; it is
not a security measure. A student who edits the zip before opening it can change the settings,
and then only gets the `check` warning. R code that unlocks a file with `Sys.chmod()` and
locks it again is not detected. A copy of a read-only file made in R with `file.copy()` is
read-only too, unless `copy.mode = FALSE` is given.

### Instructions in the handout

A handout can contain Markdown files, for example instructions or a description of the data.
A `README.md` at the top of the handout opens in preview when the student starts. Headings,
tables, code blocks, links to other files in the handout and images from the handout are
shown. Images from other websites are not loaded, and scripts and styling in the file are
removed. Formulas are not rendered. Students can switch to the source and edit it.

### What students do

1. Download the handout from the exam system and open the link.
2. Choose the handout when the app asks for it, and work on the exam.
3. Click **Download to hand in** and upload the resulting zip to the exam system. Its name
   contains the name of the exam and the time.

Reloading the page continues the same work. A new tab first shows the start screen, where
earlier work for the same exam can be continued or a new attempt can be started. *Remove my
work from this browser* (in the exam menu) is meant for shared computers.

### Settings in the link

The teacher dialog makes the link for you, for example
`https://exam-ide.example.org/#exam=stats-2027&check=1a2b3c4d`.

* **`exam`**: any name; it is shown to students. Use a different one for every exam.
* **`check`** (optional): the first 8 characters of the zip's SHA-256. Students get a warning
  if they choose another file, but can still continue. To find it, use `sha256sum handout.zip`,
  or in PowerShell `(Get-FileHash handout.zip).Hash.Substring(0,8)`. It changes whenever the
  zip is made again.
* URL parameters go before the `#`, for example
  `index.html?packages=ggplot2,forecast#exam=stats-2027`. The settings in a handout go first.

## Exam security

The app is designed for an environment in which **network access is limited to a strict
whitelist**: a lockdown browser, or a managed computer or remote desktop. Access control is the
task of that environment. The app does not try to restrict students itself, and in such an
environment it does not need to.

**Assumptions**

1. Students can only reach the exam system and the exact address of this app.
2. They start with a clean browser profile, without earlier work or notes.
3. They may use everything the app offers: R, the packages on the site and their help pages.
4. The site itself contains nothing they should not see, such as solutions in `files.zip`.

**Why that is enough**

* The app needs no other website, so the whitelist can be strict. Requests from R code are
  made by the browser and are subject to the same whitelist.
* There is no server part that stores or shares work. The app offers no way to send something
  to another student or to see their work.
* Changing the link gives no advantage. The normal app and teacher mode offer the same R
  environment and only work with files in the student's own browser. A student could make a
  new handout with teacher mode, but that only costs time.

**Points to check**

* Whitelist the exact host name, not a whole hosting domain such as `*.pages.dev`, where
  anyone can publish a site. If the address also hosts other content, students can reach that
  too.
* Students must be able to save the handout and to upload their result. Make sure that they
  cannot reach other files, such as notes on a USB stick or network drive.
* If the exam computer is wiped after the session, students must upload their zip before it
  ends: their work is only stored in that browser.
* Links to external sites (such as the source code of R) do not work with a whitelist. The app
  does not need them.
* Do a full trial in the real exam environment.

Without such an environment, for example on students' own laptops at home, treat the exam as
open book with internet access.

## What students keep, and the Reset button

* All files in the home folder are saved in the browser automatically: scripts (`.R`, `.Rmd`,
  `.qmd`) in localStorage, everything else in IndexedDB. Only files that are new or differ
  from the course zip are stored, so a teacher's later fixes to untouched files still reach
  students. Empty folders are not kept.
* **R variables are not kept**: after a reload, students run their script again.
* **Projects** (menu in the top bar) are separate sets of files within one course, for
  example one per assignment. A new project starts with the course files, or with the
  contents of a zip that the student provides (*New project from zip*). Switching restarts R.
* A project can be open in one browser tab at a time, because two tabs would overwrite each
  other's files. A second tab offers to take over, or to open another project. (Browsers
  support this check only on `https://` and `localhost`.)
* If the browser refuses to store files (storage full or blocked), or a file is over 50 MB,
  a red warning appears in the top bar with a button to download everything.
* **Reset** (toolbar or Files pane) restores the original files of the project (the course
  zip, or the zip it was created from) and removes all others. By default the student's
  scripts are put back afterwards. Unticking *Keep my R scripts* gives a completely fresh
  start. Optionally, the R workspace is cleared too.

## The Files pane

The pane starts in the home folder, and the path always begins with a Home link. Folders
outside home contain only R's own files. They can be reached after a `setwd()` with
**More → Go to working directory**, and are view-only in the Files pane and the editor. R
code can still change them; reloading the page restores them.

## Course setup (`config.json`)

`dist/config.json` (source: `public/config.json`) is read at start-up, so you can change it
without rebuilding:

```json
{
  "title": "Econometrics week 3",
  "zip": "files.zip",
  "packages": ["ggplot2", "forecast", "readxl"],
  "attach": [],
  "extraPackages": [],
  "repoUrl": "repo/",
  "repos": ["repo/"]
}
```

* **`zip`**: the course files that make up the student's home folder (`/home/web_user`).
  Put `files.zip` next to `index.html`, or use any URL that allows CORS.
  If the zip holds a single top-level folder, that folder is unpacked as the home folder.
  If no zip is found, the home folder starts empty.
* **`packages`**: the course packages, shown in the Packages pane and mirrored at build time.
  Each one is installed when it is first used: by `library()`, `require()`,
  `requireNamespace()` or `package::name`. That first use takes a few seconds longer.
  `help(package = )` and `data(package = )` only work after that.
* **`attach`**: packages to load with `library()` at start-up, behind a loading screen.
* **`storageKey`** (optional): name under which a student's scripts are saved in the browser.
  By default this depends only on the zip's name, so give each copy of the app on the same
  domain its own value, e.g. `"storageKey": "econometrics-2027"`. Changing it later hides
  scripts that were saved under the old name.
* **`webrBaseUrl`** (optional): only needed to load webR from somewhere else, such as the CDN.
* URL parameters override the file, so one deployment can serve several courses:
  `index.html?zip=week4.zip`, `?packages=ggplot2,zoo`, `?title=Week%204`.

`example-course/` contains the source of the sample `public/files.zip`.

## Known limitations

* Not every CRAN package exists as a WebAssembly build. The Packages pane shows which
  configured packages are not available. With the supplied list, `rugarch` fails: its
  dependency `mclust` is not in the webR repository.
* `readline()`/`menu()` and other interactive input are not supported in the console.
* Help pages are plain text.

# For administrators and developers

## Building

```bash
npm install
npm run build     # self-contained static site in dist/ (runs `npm run vendor` first)
npm run dev       # development server on http://localhost:5173 (run `npm run vendor` once first)
npm run preview   # serve dist/ locally
```

**Note on `npm run preview`:** installing some packages (such as `forecast` or `psych`) can fail
there with a bare `Error`, while the same build works from other web servers and on Cloudflare.
The cause is not known. Check such an error on a real deployment before looking for a bug.

Copy the contents of `dist/` to any static web host. Paths are relative, so the app also
works in a sub-folder.

### Self-hosting webR and the packages

`npm run vendor` (`scripts/vendor.mjs`, also run automatically before every build):

* copies the webR runtime from `node_modules/webr` into `public/webr-<version>/`
  (the app looks for the version it was built with);
* mirrors the packages from `config.json` (`packages` plus `extraPackages`) **and all their
  dependencies** from repo.r-wasm.org into `public/repo/`, in the same layout as the
  official repository.

The built site therefore loads nothing from third-party servers. With the current package
list, `dist/` is about 315 MB: 130 packages (about 125 MB), their source code (about 125 MB, see
[License and publishing](#license-and-publishing)), and webR and the app itself. Downloads are cached in
`public/repo/`; `node scripts/vendor.mjs --clean` re-downloads everything. After changing the
package list, rebuild (or just run `npm run vendor` and copy `public/repo/` to the server).

Students can only load packages that are in the mirror. Add packages to `extraPackages` to
mirror them without listing them in the Packages pane.

To use the public CDN instead, set `"webrBaseUrl": "https://webr.r-wasm.org/v0.6.1/"`,
`"repoUrl": "https://repo.r-wasm.org/"` and `"repos": ["https://repo.r-wasm.org/"]`.

Your web server should serve `.wasm` files as `application/wasm` (most do). A
404 for `PACKAGES.rds` in the browser console is harmless: R then reads `PACKAGES` instead.

### Web server configuration

The app works on any static host, but two kinds of response headers improve it: caching
headers (faster reloads) and cross-origin isolation (the Stop button, see
[below](#interrupting-long-computations)). Compression also helps a lot on a first visit.

**Caddy** (example), with the contents of `dist/` in `/var/www/html/webr-test/`:

```caddyfile
my-domain.com {
        root * /var/www/html
        encode zstd gzip

        # Files with a version or hash in their name never change
        @versioned {
                path_regexp ^/webr-test/(assets/|webr-[0-9]|repo/.*\.tgz$)
                file
        }
        header @versioned Cache-Control "public, max-age=31536000, immutable"

        # Entry page: always check for a new version
        @page path /webr-test/ /webr-test/index.html
        header @page Cache-Control "no-cache"

        # Cross-origin isolation, for the Stop button
        header /webr-test/* Cross-Origin-Opener-Policy "same-origin"
        header /webr-test/* Cross-Origin-Embedder-Policy "require-corp"

        file_server
}
```

Use `path_regexp` for the packages: in a Caddy `path` matcher such as `/repo/*.tgz`, the
`*` does not match sub-folders.

**Cloudflare** (Workers and Pages) reads the same settings from `public/_headers`. Its paths
assume that the app is at the root of the site. See [Deploying to Cloudflare](#deploying-to-cloudflare). **GitHub Pages** does not support custom headers: the
app works, but without the Stop button and with short caching.

If the app fails with `error occurred initialising the webR SharedBufferChannel worker`
just after the isolation headers were added, the browser still has old files cached: reload
once with Shift+F5.

## Deploying to Cloudflare

The workflow `.github/workflows/deploy.yml` publishes the site with Cloudflare Workers (static
files only). Pushing code does not deploy anything; a version tag does:

```bash
git tag v1.0
git push origin v1.0
```

1. GitHub builds the site and puts it on the **test address**,
   `https://exam-ide-r-test.<account>.workers.dev`.
2. Try it there. The workflow waits for you under **Actions** on GitHub.
3. Click **Review deployments → Approve and deploy**. The same files, without a new build, go to
   the **live address**, `https://exam-ide-r.<account>.workers.dev`, and are kept as `site.zip`
   in a GitHub release. Or click **Reject**, and nothing goes live.

**Going back to an earlier version:** open **Actions → Deploy → Run workflow** and enter the
version, for example `v1.0`. It uses the files of that release and asks for approval too.

Avoid going live during an exam period. Links made with teacher mode contain the address of
the site they were made on, so make real handouts on the live address.

### One-time setup

1. **Cloudflare:** create an account and open *Workers & Pages* once, which gives you a
   `<account>.workers.dev` address. Note the *Account ID* shown there.
2. **Cloudflare:** create an API token (*Manage account → Account API tokens*) with only the
   permission *Account → Workers Scripts → Edit*.
3. **GitHub:** under *Settings → Secrets and variables → Actions*, add the repository secrets
   `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. **GitHub:** under *Settings → Environments*, create an environment called `production`,
   tick *Required reviewers* and add yourself. Leave *Prevent self-review* off if you are the
   only one. The workflow stops with an error if this step is missing.

The names of the sites are in `wrangler.jsonc` (live) and in the workflow (test).

## Interrupting long computations

The Stop button and `Ctrl+C` interrupt need webR's SharedArrayBuffer channel, which
browsers only enable on *cross-origin isolated* pages. Serve the site with:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

`public/_headers` does this on Netlify and Cloudflare Pages, and `npm run dev/preview` set
them too. For Caddy, see [Web server configuration](#web-server-configuration). On hosts that
cannot set headers (e.g. GitHub Pages), everything else still works; only the Stop button is
disabled. An endless loop then requires a page reload.

## License and publishing

The code of this project is available under the [MIT License](LICENSE), without any warranty.
It was written by Claude, an AI model made by Anthropic, at the direction of the person who
started the project. To the extent that there is copyright in it, it is available under that
license.

A **built site** also contains R, webR, R packages and JavaScript libraries, which have their
own licenses. R, webR and many packages are under the GPL, so whoever publishes the site has
to follow the GPL (version 3) for it as a whole, which includes offering the source code.
`npm run licenses` (`scripts/licenses.mjs`, part of `npm run build`) takes care of this. It
adds the following to the site, and the About window (under the help button) links to it:

* `licenses.html`: the licenses and copyright notices of all parts;
* `source/packages/`: the source code of every R package in the mirror, about 130 MB;
* `source/exam-ide-for-r-source.zip`: the source code of this app.

**Always publish these together with the rest of `dist/`.** To show a link to the project page
in the About window, add `"repository": "https://github.com/..."` to `package.json`.

`dist/`, the webR runtime, the package mirror and the package sources are not in git; the
build makes them. Every `npm run build` fetches the newest package versions. For an exam,
publish a `dist/` that you have tested, rather than building again on the host (the workflow
for Cloudflare does this). To rebuild
only the app with the packages you already have, use
`npm run licenses` followed by `npx vite build`.
