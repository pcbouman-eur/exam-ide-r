# Roadmap

Ideas for later versions of Exam IDE for R. Nothing here is planned for a specific date, and
nothing is promised: which ideas are worth building depends on what courses and exams need.
Comments are welcome as a GitHub issue.

| Idea | Useful when | Effort |
| --- | --- | --- |
| [R Markdown and Quarto](#r-markdown-and-quarto) | A course uses `.Rmd` or `.qmd` files | Medium |
| [Fixed package versions](#fixed-package-versions) | The app is used for real exams | Small |
| [Patches for webR packages](#patches-for-webr-packages) | A course needs a package such as `rugarch` | Medium |
| [Own package builds](#own-package-builds) | A course needs a package such as `opera` | Large |
| [Packages for desktop R](#packages-for-desktop-r) | Students also use RStudio or another desktop R | Medium |

## R Markdown and Quarto

**Why:** `.Rmd` and `.qmd` files mix text and R code, and are common in teaching. The app can
edit them, but has no way to run their code chunks.

**How:** first a command to run a chunk, and Ctrl+Enter inside chunks. Turning a whole file into
a document ("knitting") is a separate, larger step.

**Keep in mind:** standard R Markdown and Quarto rely on programs outside R (Pandoc, Quarto), so
a rendered document would probably differ from the one made by RStudio.

## Fixed package versions

**Why:** each build downloads the newest package versions that webR offers. A new build can
therefore contain other versions than the one that was tested.

**How:** a lock file in the repository lists the exact version and checksum of every package.
The build stops if it cannot get exactly those files, and a separate command updates the list.

**Keep in mind:** webR's repository may drop older versions, so the package files of a tested
version must be kept too. Releases already contain the complete site (`site.zip`), and going
back to an earlier release does not build anything again.

## Patches for webR packages

**Why:** some packages exist for webR but do not load because of one missing dependency.
`rugarch` (GARCH models) is an example: it needs `ks`, which needs `mclust`, and `mclust` is not
available for webR. In a first experiment, `rugarch` worked with a small stand-in for `mclust`.

**How:** a directory `patches/<package>/` describes the change, the exact version it applies to,
and a small test. The build applies the patch, gives the package its own version number, runs
the test in webR and stops if it fails. The license page states what was changed.

**Keep in mind:** every patch needs maintenance when the package changes. It is better to have
the change made in the original package, so that the patch can be removed. For standard GARCH
models, `fGarch` is available for webR without a patch.

## Own package builds

**Why:** some packages are not in webR's repository at all. `opera` (combining forecasts) is an
example: it was removed from CRAN, but its source is still available.

**How:** a directory `packages/<package>/` holds the source, a finished webR build and a test.
The build adds it to the package repository of the site.

**Keep in mind:** building packages needs webR's build tools (Docker), and the project then has to
follow updates itself. Alternatives such as `forecastHybrid` or `profoc` may be enough.

## Packages for desktop R

**Why:** the site already contains a package repository in the same layout as CRAN. It could also
offer packages to RStudio, for example when computers can only reach a few websites, or when
everyone in a course should use the same versions.

**How:** each platform has its own folder, so they do not affect each other or the app:

```
repo/bin/emscripten/contrib/4.6/     webR (what the app uses now)
repo/bin/windows/contrib/4.6/        Windows
```

An optional setting in `config.json`, off by default, would name the extra platforms and R
versions. The build would copy the ready-made packages from CRAN, so nothing has to be compiled.
Windows with one R version is a sensible first step.

**Keep in mind:**

* Packages only work with the R version (such as 4.6) that they were made for.
* CRAN has no ready-made packages for Linux.
* CRAN and webR can have different versions of the same package, so results may differ slightly.
* Cloudflare allows at most 25 MiB per file, and the site becomes larger.
* The source code of these packages has to be offered too, see
  [License and publishing](README.md#license-and-publishing).
* If the computers are prepared by an IT department, installing the packages beforehand is
  simpler and avoids downloads during an exam.
