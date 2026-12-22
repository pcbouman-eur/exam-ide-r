# Helper functions for the web IDE. They live in an attached environment
# ("tools:ide") so they do not clutter the global environment.
local({
  tools <- new.env()

  tools$.ide_format_call <- function(cond) {
    call <- conditionCall(cond)
    if (is.null(call)) return("")
    txt <- paste(deparse(call, nlines = 1L), collapse = "")
    if (txt %in% c("eval(expr, envir)", "eval(expr, globalenv())", "eval(ex, envir)", "eval(ei, envir)")) return("")
    txt
  }

  # Evaluate `code` (a single string) like the R REPL would: expression by
  # expression, auto-printing visible values, reporting messages, warnings and
  # errors on stderr. Returns "incomplete", "error" or "ok".
  tools$.ide_run <- function(code) {
    exprs <- tryCatch(parse(text = code, keep.source = FALSE), error = function(e) e)
    if (inherits(exprs, "error")) {
      msg <- conditionMessage(exprs)
      if (grepl("unexpected end of input|unexpected INCOMPLETE_STRING", msg))
        return("incomplete")
      msg <- sub("^<text>:", "", msg)
      cat("Error: ", msg, "\n", sep = "", file = stderr())
      return("error")
    }
    status <- "ok"
    for (expr in exprs) {
      failed <- FALSE
      withCallingHandlers(
        tryCatch({
          res <- withVisible(eval(expr, globalenv()))
          if (res$visible) {
            if (isS4(res$value)) methods::show(res$value) else print(res$value)
          }
        }, error = function(e) {
          call <- .ide_format_call(e)
          if (nzchar(call)) cat("Error in ", call, " : ", conditionMessage(e), "\n", sep = "", file = stderr())
          else cat("Error: ", conditionMessage(e), "\n", sep = "", file = stderr())
          failed <<- TRUE
        }, interrupt = function(i) {
          cat("\nInterrupted\n", file = stderr())
          failed <<- TRUE
        }),
        warning = function(w) {
          call <- .ide_format_call(w)
          if (nzchar(call)) cat("Warning message:\nIn ", call, " : ", conditionMessage(w), "\n", sep = "", file = stderr())
          else cat("Warning message:\n", conditionMessage(w), "\n", sep = "", file = stderr())
          invokeRestart("muffleWarning")
        },
        message = function(m) {
          cat(conditionMessage(m), sep = "", file = stderr())
          invokeRestart("muffleMessage")
        }
      )
      if (failed) { status <- "error"; break }
    }
    status
  }

  # Describe the objects in the global environment for the Environment pane.
  tools$.ide_env <- function() {
    env <- globalenv()
    nms <- ls(env)
    if (!length(nms)) return(data.frame(name = character(), group = character(), cls = character(), desc = character()))
    rows <- lapply(nms, function(n) {
      x <- get(n, envir = env)
      cls <- class(x)[1]
      group <- if (is.data.frame(x) || is.matrix(x)) "data" else if (is.function(x)) "function" else "value"
      desc <- tryCatch({
        if (is.data.frame(x)) sprintf("%d obs. of %d variable%s", nrow(x), ncol(x), if (ncol(x) == 1) "" else "s")
        else if (is.function(x)) paste(deparse(args(x))[1], collapse = "")
        else if (is.matrix(x)) sprintf("%s [%d x %d]", typeof(x), nrow(x), ncol(x))
        else {
          s <- utils::capture.output(utils::str(x, give.attr = FALSE, vec.len = 2, max.level = 0, nchar.max = 120))
          paste(trimws(s[1]), collapse = "")
        }
      }, error = function(e) cls)
      c(n, group, cls, substr(desc, 1, 200))
    })
    m <- do.call(rbind, rows)
    data.frame(name = m[, 1], group = m[, 2], cls = m[, 3], desc = m[, 4])
  }

  # Convert (part of) an object into a data frame of strings for the viewer.
  tools$.ide_view <- function(x, max_rows = 1000L) {
    if (is.matrix(x)) x <- as.data.frame(x)
    if (!is.data.frame(x)) x <- data.frame(value = I(utils::capture.output(print(x))))
    n <- nrow(x)
    x <- utils::head(x, max_rows)
    out <- as.data.frame(lapply(x, function(col) if (is.list(col)) vapply(col, function(v) paste(format(v), collapse = ", "), "") else format(col)),
                         stringsAsFactors = FALSE, check.names = FALSE)
    names(out) <- names(x)
    out <- cbind(` ` = rownames(x), out, stringsAsFactors = FALSE)
    attr(out, "total_rows") <- n
    out
  }

  # Tab completion using R's own completion machinery.
  tools$.ide_complete <- function(line, cursor) {
    utils:::.assignLinebuffer(line)
    utils:::.assignEnd(cursor)
    token <- utils:::.guessTokenFromLine()
    utils:::.completeToken()
    c(token, utils:::.retrieveCompletions())
  }

  # List a directory for the Files pane.
  tools$.ide_ls <- function(path) {
    f <- list.files(path, all.files = TRUE, no.. = TRUE, full.names = TRUE)
    f <- f[basename(f) != "default.profraw"] # written by the WebAssembly runtime
    if (!length(f)) return(data.frame(name = character(), dir = logical(), size = numeric(), mtime = character()))
    info <- file.info(f)
    data.frame(name = basename(f), dir = info$isdir, size = info$size,
               mtime = format(info$mtime, "%Y-%m-%d %H:%M"))
  }

  # "ok", "incomplete" or "error": used by the editor to find the end of a statement.
  tools$.ide_parse_status <- function(code) {
    tryCatch({ parse(text = code, keep.source = FALSE); "ok" }, error = function(e) {
      if (grepl("unexpected end of input|unexpected INCOMPLETE_STRING", conditionMessage(e))) "incomplete" else "error"
    })
  }

  # View(x) opens the data viewer in the IDE.
  tools$.ide_view_obj <- NULL
  tools$View <- function(x, title) {
    if (missing(title)) title <- paste(deparse(substitute(x))[1], collapse = "")
    assign(".ide_view_obj", x, envir = as.environment("tools:ide"))
    webr::eval_js(sprintf("Module.webr.channel.write({ type: 'ideView', data: { title: %s } });",
                          encodeString(title, quote = '"')))
    invisible(NULL)
  }

  attach(tools, name = "tools:ide", warn.conflicts = FALSE)
})
invisible(NULL)
