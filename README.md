# Exam IDE for R

A static single-page app that runs R entirely in the student's browser
([webR](https://docs.r-wasm.org/webr/latest/)). There is no server-side R, so any
static host works: GitHub Pages, Netlify, a university web space, or a folder on a USB stick
served by any web server.

Panes (resizable, layout remembered):

| Pane | What it does |
| --- | --- |
| **Editor** (Monaco) | Tabs, R syntax highlighting, R-aware autocompletion, autosave. `Ctrl+Enter` runs the line/selection (multi-line statements are detected), `Ctrl+Shift+Enter` runs everything, `Ctrl+Shift+S` sources the file, `Alt+-` inserts `<-`. |
| **Console** (xterm.js) | R prompt with history (↑/↓), Tab completion, continuation prompts (`+`), multi-line paste, `Esc`/`Ctrl+C` to cancel or interrupt. |
| **Environment / History** | Objects in the global environment grouped like RStudio. Click a data frame (or call `View(df)`) to open the data viewer. |
| **Files / Plots / Packages / Help** | Browse, upload (drag and drop), download (also the whole folder as `.zip`), rename and delete files. Import data files with one click. Plots keep their history and can be downloaded as PNG. Help shows `?topic`. |

## Building

```bash
npm install
npm run build     # self-contained static site in dist/ (runs `npm run vendor` first)
npm run dev       # development server on http://localhost:5173 (run `npm run vendor` once first)
npm run preview   # serve dist/ locally
```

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
list, `dist/` is about 190 MB, of which 123 MB is 130 packages. Downloads are cached in
`public/repo/`; `node scripts/vendor.mjs --clean` re-downloads everything. After changing the
package list, rebuild (or just run `npm run vendor` and copy `public/repo/` to the server).

Students can only `webr::install()` packages that are in the mirror. Add them to
`extraPackages` to mirror them without installing them at start-up.

To use the public CDN instead, set `"webrBaseUrl": "https://webr.r-wasm.org/v0.6.1/"`,
`"repoUrl": "https://repo.r-wasm.org/"` and `"repos": ["https://repo.r-wasm.org/"]`.

Your web server should serve `.wasm` files as `application/wasm` (most do). A
404 for `PACKAGES.rds` in the browser console is harmless: R then reads `PACKAGES` instead.

### Web server configuration

The app works on any static host, but two kinds of response headers improve it: caching
headers (faster reloads) and cross-origin isolation (the Stop button, see
[below](#interrupting-long-computations)). Compression also helps a lot on a first visit.

**Caddy**, with the contents of `dist/` in `/var/www/html/webr-test/`:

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

**Cloudflare Pages** reads the same settings from `public/_headers`. Its paths assume that
the app is at the root of the site. **GitHub Pages** does not support custom headers: the
app works, but without the Stop button and with short caching.

If the app fails with `error occurred initialising the webR SharedBufferChannel worker`
just after the isolation headers were added, the browser still has old files cached: reload
once with Shift+F5.

## Configuration for teachers (`config.json`)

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
* **`packages`**: mirrored at build time and installed at start-up, behind a loading screen. Browsers cache the downloads, so later
  visits are fast.
* **`attach`**: packages to load with `library()` automatically once installed.
* **`storageKey`** (optional): name under which a student's scripts are saved in the browser.
  By default this depends only on the zip's name, so give each copy of the app on the same
  domain its own value, e.g. `"storageKey": "econometrics-2027"`. Changing it later hides
  scripts that were saved under the old name.
* **`webrBaseUrl`** (optional): only needed to load webR from somewhere else, such as the CDN.
* URL parameters override the file, so one deployment can serve several courses:
  `index.html?zip=week4.zip`, `?packages=ggplot2,zoo`, `?title=Week%204`.

`example-course/` contains the source of the sample `public/files.zip`.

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

## Exam mode

A link with `#exam=<key>` opens the app in exam mode, for example:

```
https://my-domain.com/webr-test/#exam=stats-2027&check=1a2b3c4d
```

1. The student downloads the handout (a zip file) from the exam system and opens the link.
2. The app asks for the handout and starts a project with its files.
3. **Download to hand in** gives a zip with all files, named after the key and the time.

Reloading the page continues the same work. A new tab always shows the start screen, where
earlier work for the same key can be continued or a new attempt can be started. *Remove my
work from this browser* (in the exam menu) is meant for shared computers.

### Making a handout (teacher mode)

Open the app with `#teacher=true` and put the exam files in a project. **Create exam handout**
then lets you choose the files and packages, and gives you the zip and the matching link.

* **Preview as student** opens the handout in a new tab as a temporary project, before you
  create it. It is separate from your own projects and from real attempts, and is deleted with
  *Preview: close and delete*, or when you start another preview after closing the tab.
* Files whose name suggests solutions, and hidden files, are not selected at first.
* The link uses the address of the site you are on, so make the handout on the site that is
  used for the exam.
* Teacher mode is not protected; it gives no access to other people's files.

### Settings in the link

* **`exam`**: any name; it is shown to students. Use a different one for every exam.
* **`check`** (optional): the first 8 characters of the zip's SHA-256. Students get a warning
  if they choose another file, but can still continue. To find it, use `sha256sum handout.zip`,
  or in PowerShell `(Get-FileHash handout.zip).Hash.Substring(0,8)`. It changes whenever the
  zip is made again.
* Combine it with URL parameters, which go before the `#`:
  `index.html?packages=ggplot2,forecast#exam=stats-2027`. Fewer packages start faster.

Exam mode is a convenience, not a security measure: students can change the link or open the
normal app. Use it in an environment that limits network access. The app only needs access to
its own site.

## The Files pane

The pane starts in the home folder, and the path always begins with a Home link. Folders
outside home contain only R's own files. They can be reached after a `setwd()` with
**More → Go to working directory**, and are view-only in the Files pane and the editor. R
code can still change them; reloading the page restores them.

## Interrupting long computations

The Stop button and `Ctrl+C` interrupt need webR's SharedArrayBuffer channel, which
browsers only enable on *cross-origin isolated* pages. Serve the site with:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

`public/_headers` does this on Netlify and Cloudflare Pages, and `npm run dev/preview` set
them too. For Caddy, see [Web server configuration](#web-server-configuration). On hosts that cannot set headers (e.g. GitHub Pages), everything else still works;
only the Stop button is disabled. An endless loop then requires a page reload.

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
publish a `dist/` that you have tested, rather than building again on the host. To rebuild
only the app with the packages you already have, use `npx vite build`.

## Known limitations

* Not every CRAN package exists as a WebAssembly build. The Packages pane shows which
  configured packages failed to install. With the supplied list, `rugarch` fails: its
  dependency `mclust` is not in the webR repository.
* `readline()`/`menu()` and other interactive input are not supported in the console.
* Help pages are plain text.
