import * as monaco from 'monaco-editor'
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker'
import { complete } from './r/session'

// Only the generic editor worker is needed (R has no language-service worker).
self.MonacoEnvironment = { getWorker: () => new EditorWorker() }

// R completions from R's own completion engine (same as the console's Tab).
monaco.languages.registerCompletionItemProvider('r', {
  triggerCharacters: ['$', '@', ':'],
  async provideCompletionItems(model, position) {
    const line = model.getLineContent(position.lineNumber).slice(0, position.column - 1)
    const res = await complete(line, line.length)
    if (!res || res.length < 2) return { suggestions: [] }
    const [token, ...options] = res
    // R completes whole tokens like "df$col"; replace only the part after the
    // last $ / @ / :: so Monaco's filtering works on what the user typed.
    const sep = Math.max(token.lastIndexOf('$'), token.lastIndexOf('@'), token.lastIndexOf(':'))
    const typed = token.slice(sep + 1)
    const range = {
      startLineNumber: position.lineNumber,
      endLineNumber: position.lineNumber,
      startColumn: position.column - typed.length,
      endColumn: position.column,
    }
    const suggestions = [...new Set(options)].map((o) => {
      const label = sep >= 0 && o.startsWith(token.slice(0, sep + 1)) ? o.slice(sep + 1) : o
      return {
        label,
        insertText: label,
        kind: label.endsWith('=') || label.endsWith('= ')
          ? monaco.languages.CompletionItemKind.Property
          : monaco.languages.CompletionItemKind.Function,
        range,
      }
    })
    return { suggestions }
  },
})

export default monaco

export function languageFor(path) {
  const ext = path.split('.').pop().toLowerCase()
  return (
    {
      r: 'r',
      rprofile: 'r',
      rmd: 'markdown',
      qmd: 'markdown',
      md: 'markdown',
      json: 'json',
      yml: 'yaml',
      yaml: 'yaml',
      html: 'html',
      xml: 'xml',
      css: 'css',
      js: 'javascript',
      py: 'python',
      sql: 'sql',
      tex: 'latex',
      sh: 'shell',
    }[ext] || 'plaintext'
  )
}
