export const ROLES = ['OWNER', 'EDITOR', 'VIEWER'] as const
export type Role = (typeof ROLES)[number]

export const LANGUAGES = [
  'javascript',
  'typescript',
  'python',
  'html',
  'css',
  'json',
  'markdown',
  'c',
  'cpp',
  'csharp',
  'go',
  'java',
  'php',
  'ruby',
  'rust',
  'shell',
  'sql',
  'yaml',
] as const
export type ProjectLanguage = (typeof LANGUAGES)[number]

export const LANGUAGE_LABELS: Record<ProjectLanguage, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python',
  html: 'HTML',
  css: 'CSS',
  json: 'JSON',
  markdown: 'Markdown',
  c: 'C',
  cpp: 'C++',
  csharp: 'C#',
  go: 'Go',
  java: 'Java',
  php: 'PHP',
  ruby: 'Ruby',
  rust: 'Rust',
  shell: 'Shell',
  sql: 'SQL',
  yaml: 'YAML',
}

const starters: Record<ProjectLanguage, { name: string; content: string }> = {
  javascript: {
    name: 'index.js',
    content: 'function greet(name) {\n  return `Hello, ${name}`\n}\n\nconsole.log(greet("Calidad"))\n',
  },
  typescript: {
    name: 'index.ts',
    content: 'function greet(name: string): string {\n  return `Hello, ${name}`\n}\n\nconsole.log(greet("Calidad"))\n',
  },
  python: {
    name: 'main.py',
    content: 'def greet(name: str) -> str:\n    return f"Hello, {name}"\n\nprint(greet("Calidad"))\n',
  },
  html: {
    name: 'index.html',
    content: '<!DOCTYPE html>\n<html lang="en">\n  <body>\n    <h1>Hello, Calidad</h1>\n  </body>\n</html>\n',
  },
  css: {
    name: 'styles.css',
    content: 'body {\n  font-family: sans-serif;\n  color: #cccccc;\n  background: #1e1e1e;\n}\n',
  },
  json: {
    name: 'data.json',
    content: '{\n  "message": "Hello, Calidad"\n}\n',
  },
  markdown: {
    name: 'README.md',
    content: '# Hello, Calidad\n\nStart writing here.\n',
  },
  c: {
    name: 'main.c',
    content: '#include <stdio.h>\n\nint main(void) {\n  printf("Hello, Calidad\\n");\n  return 0;\n}\n',
  },
  cpp: {
    name: 'main.cpp',
    content: '#include <iostream>\n\nint main() {\n  std::cout << "Hello, Calidad\\n";\n  return 0;\n}\n',
  },
  csharp: {
    name: 'Program.cs',
    content: 'Console.WriteLine("Hello, Calidad");\n',
  },
  go: {
    name: 'main.go',
    content: 'package main\n\nimport "fmt"\n\nfunc main() {\n  fmt.Println("Hello, Calidad")\n}\n',
  },
  java: {
    name: 'Main.java',
    content: 'class Main {\n  public static void main(String[] args) {\n    System.out.println("Hello, Calidad");\n  }\n}\n',
  },
  php: {
    name: 'index.php',
    content: '<?php\n\necho "Hello, Calidad\\n";\n',
  },
  ruby: {
    name: 'main.rb',
    content: 'def greet(name)\n  "Hello, #{name}"\nend\n\nputs greet("Calidad")\n',
  },
  rust: {
    name: 'main.rs',
    content: 'fn main() {\n  println!("Hello, Calidad");\n}\n',
  },
  shell: {
    name: 'main.sh',
    content: '#!/bin/sh\n\necho "Hello, Calidad"\n',
  },
  sql: {
    name: 'query.sql',
    content: 'SELECT \'Hello, Calidad\' AS message;\n',
  },
  yaml: {
    name: 'config.yaml',
    content: 'message: Hello, Calidad\n',
  },
}

const RANK: Record<Role, number> = { VIEWER: 1, EDITOR: 2, OWNER: 3 }

export function roleAtLeast(role: Role, required: Role): boolean {
  return RANK[role] >= RANK[required]
}

export function canRead(role: Role): boolean {
  return roleAtLeast(role, 'VIEWER')
}

export function canEdit(role: Role): boolean {
  return roleAtLeast(role, 'EDITOR')
}

export function canManage(role: Role): boolean {
  return role === 'OWNER'
}

export function canRun(role: Role): boolean {
  return roleAtLeast(role, 'EDITOR')
}

export function entryFile(language: ProjectLanguage): { name: string; content: string } {
  return starters[language]
}

const PATH_LANGUAGE: Record<string, string> = {
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  json: 'json',
  md: 'markdown',
  css: 'css',
  html: 'html',
  htm: 'html',
  yml: 'yaml',
  yaml: 'yaml',
  sh: 'shell',
  sql: 'sql',
  rs: 'rust',
  go: 'go',
  java: 'java',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cs: 'csharp',
  rb: 'ruby',
  php: 'php',
  toml: 'ini',
  env: 'ini',
  txt: 'plaintext',
}

export function languageFromPath(path: string): string {
  const slash = path.lastIndexOf('/')
  const name = slash >= 0 ? path.slice(slash + 1) : path
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return 'plaintext'
  const extension = name.slice(dot + 1).toLowerCase()
  return PATH_LANGUAGE[extension] ?? 'plaintext'
}

/** True when the path does not pin a concrete editor language (e.g. untitled.txt). */
export function pathLanguageIsAmbiguous(path: string): boolean {
  return languageFromPath(path) === 'plaintext'
}

/**
 * Guess Monaco language from file contents. Used for untitled / .txt files
 * so syntax highlighting appears as the user types.
 */
export function languageFromContent(content: string): string {
  const text = content.replace(/^\uFEFF/, '').trimStart()
  if (!text) return 'plaintext'
  const sample = text.slice(0, 4000)
  const lower = sample.toLowerCase()

  if (/^#!/.test(sample)) {
    if (/python/.test(lower)) return 'python'
    if (/node|deno/.test(lower)) return 'javascript'
    return 'shell'
  }

  if (/^<!doctype\s+html\b|^<html\b/i.test(sample) || /<\/?(html|head|body|div|span|script|style|link|meta)\b/i.test(sample)) {
    return 'html'
  }

  if (/^(\s*\{[\s\S]*\}|\s*\[[\s\S]*\])\s*$/.test(sample)) {
    try {
      JSON.parse(sample)
      return 'json'
    } catch {
      // fall through
    }
  }

  if (
    /\b(interface|type)\s+[A-Za-z_$]/.test(sample) ||
    /\b(implements|readonly|keyof|namespace)\b/.test(sample) ||
    /:\s*(string|number|boolean|any|unknown|void|never)\b/.test(sample)
  ) {
    return 'typescript'
  }

  if (
    /\b(def|class)\s+\w+\s*(\(|:)/.test(sample) ||
    /^\s*(from\s+\S+\s+import|import\s+\S+)/m.test(sample) ||
    /\bprint\s*\(/.test(sample) ||
    /^\s*@\w+/m.test(sample) && /\bdef\s+/.test(sample)
  ) {
    return 'python'
  }

  if (
    /\b(function|const|let|var|class|import|export|async|await)\b/.test(sample) ||
    /=>/.test(sample) ||
    /\b(console|document|window)\./.test(sample) ||
    /require\s*\(/.test(sample)
  ) {
    return 'javascript'
  }

  if (
    /\{[^}]*:[^;}]+;/.test(sample) ||
    /@(media|keyframes|import|font-face)\b/i.test(sample) ||
    /\b(margin|padding|display|color|background)\s*:/.test(sample)
  ) {
    return 'css'
  }

  if (/^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP)\b/im.test(sample)) {
    return 'sql'
  }

  if (/^#{1,6}\s+\S/m.test(sample) || /^```/m.test(sample) || /^\s*[-*+]\s+\S/m.test(sample)) {
    return 'markdown'
  }

  if (/^\s*(package|func|import)\s+/m.test(sample) && /\bfunc\s+\w+\s*\(/.test(sample)) {
    return 'go'
  }

  if (/\bfn\s+\w+|^\s*(use|mod|pub)\s+/m.test(sample)) {
    return 'rust'
  }

  if (/^\s*(public\s+)?(class|interface)\s+\w+/m.test(sample) && /\bSystem\./.test(sample)) {
    return 'csharp'
  }

  if (/^\s*(public\s+)?(class|interface)\s+\w+/m.test(sample) && /\b(void|static|System\.out)\b/.test(sample)) {
    return 'java'
  }

  if (/<\?php\b/.test(sample)) return 'php'
  if (/^\s*(def|class|module|require|puts)\b/m.test(sample) && /\bend\b/.test(sample)) return 'ruby'

  if (/^---\s*$/m.test(sample) || /^\s*[\w.-]+\s*:\s*.+$/m.test(sample) && !/[{;]/.test(sample)) {
    return 'yaml'
  }

  return 'plaintext'
}

/** Prefer a clear path extension; otherwise sniff the buffer. */
export function languageForEditor(path: string, content: string): string {
  if (!pathLanguageIsAmbiguous(path)) return languageFromPath(path)
  return languageFromContent(content)
}

/** Files created via double-click new tab that still need a real name/type. */
export function isUntitledFile(name: string): boolean {
  return /^untitled(-\d+)?\.txt$/i.test(name)
}

const LANGUAGE_EXTENSION: Record<string, string> = {
  javascript: 'js',
  typescript: 'ts',
  python: 'py',
  html: 'html',
  css: 'css',
  json: 'json',
  markdown: 'md',
  c: 'c',
  cpp: 'cpp',
  csharp: 'cs',
  go: 'go',
  java: 'java',
  php: 'php',
  ruby: 'rb',
  rust: 'rs',
  shell: 'sh',
  sql: 'sql',
  yaml: 'yml',
  plaintext: 'txt',
}

export function extensionForLanguage(language: string): string {
  return LANGUAGE_EXTENSION[language] ?? 'txt'
}

export function withLanguageExtension(name: string, language: string): string {
  const trimmed = name.trim()
  const base = trimmed.includes('.') ? trimmed.slice(0, trimmed.lastIndexOf('.')) : trimmed
  const stem = (base || 'untitled').replace(/[\\/\0]/g, '')
  return `${stem}.${extensionForLanguage(language)}`
}
