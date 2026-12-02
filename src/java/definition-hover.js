'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { fileURLToPath } = require('node:url');

const javaSignature = /^\s*```java\s*\n([^\r\n]+)\n```\s*$/i;
const sourceLink = /^Source:\s*\*?\[[^\]\r\n]*\]\((file:\/\/\/[^)]+\.java#\d+)\)\*?\s*$/i;
const maxSourceBytes = 256 * 1024;

function signatureParts(value) {
  const code = javaSignature.exec(value)?.[1]?.trim();
  if (!code) return;
  const method = /(?:^|\.)([\p{L}_$][\p{L}\p{N}_$]*)\s*\(/gu;
  let found, next;
  while ((next = method.exec(code))) found = next;
  if (!found || found.index < 1) return;
  const owner = /([\p{L}_$][\p{L}\p{N}_$]*)\.$/u.exec(code.slice(0, found.index + 1))?.[1];
  return owner ? { owner, method: found[1], code } : undefined;
}

async function sourceDeclaration(link, method) {
  try {
    const url = new URL(link);
    const lineNumber = Number(url.hash.slice(1));
    if (!Number.isSafeInteger(lineNumber) || lineNumber < 1) return;
    url.hash = '';
    const file = fileURLToPath(url);
    if (path.extname(file).toLowerCase() !== '.java') return;
    const stat = await fs.stat(file);
    if (!stat.isFile() || stat.size > maxSourceBytes) return;
    const lines = (await fs.readFile(file, 'utf8')).split(/\r?\n/);
    const escaped = method.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const exactMethod = new RegExp(`\\b${escaped}\\s*\\(`, 'g');
    // JDT may link to the class row immediately before the method, and a
    // compact source file can put both declarations on the same line.
    for (let offset = 0; offset <= 5; offset++) {
      const candidate = lines[lineNumber - 1 + offset]?.trim();
      if (!candidate) continue;
      exactMethod.lastIndex = 0;
      for (const match of candidate.matchAll(exactMethod)) {
        const before = candidate.slice(0, match.index);
        const start = Math.max(before.lastIndexOf('{'), before.lastIndexOf('}'), before.lastIndexOf(';')) + 1;
        const prefix = candidate.slice(start, match.index).trim();
        if (!prefix || /^(?:return|throw|if|for|while|switch|new)\b/.test(prefix) || /(?:=|\.|->)\s*$/.test(prefix)) continue;
        const declaration = candidate.slice(start).split(/[{};]/, 1)[0].trim();
        if (declaration.includes(')') && declaration.length <= 240) return declaration;
      }
    }
  } catch { /* A missing or virtual source keeps the JDT signature. */ }
}

async function compactJavaDefinitionHover(vscode, hover) {
  if (!hover || !Array.isArray(hover.contents) || hover.contents.length < 2) return hover;
  const value = item => typeof item === 'string' ? item : item?.value;
  const signature = signatureParts(value(hover.contents[0]));
  const link = sourceLink.exec(value(hover.contents[1]) || '')?.[1];
  if (!signature || !link) return hover;
  const declaration = await sourceDeclaration(link, signature.method) || signature.code;
  const compact = new vscode.MarkdownString();
  compact.appendText(signature.owner).appendMarkdown('\n').appendCodeblock(declaration, 'java');
  return new vscode.Hover([compact, ...hover.contents.slice(2)], hover.range);
}

module.exports = { compactJavaDefinitionHover, signatureParts, sourceDeclaration };
