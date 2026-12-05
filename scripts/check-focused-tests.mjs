import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const FOCUSED_TEST_PATTERNS = [
  {
    label: '.only',
    regex:
      /\b(?:describe|it|test|suite|context|specify)\b(?:\s*\.\s*[A-Za-z_$][\w$]*)*(?:\s*\?\.\s*|\s*\.\s*)only\b(?:\s*\(|\s*\.\s*each\s*\()/g,
  },
  {
    label: '.only',
    regex:
      /\b(?:describe|it|test|suite|context|specify)\b(?:\s*\.\s*[A-Za-z_$][\w$]*)*(?:\s*\?\.\s*|\s*)\[\s*(['"])only\1\s*\](?:\s*\(|\s*\.\s*each\s*\()/g,
  },
  { label: 'fit', regex: /\bfit\s*\(/g },
  { label: 'fdescribe', regex: /\bfdescribe\s*\(/g },
];

const IGNORED_DIRECTORIES = new Set(['.angular', '.git', 'dist', 'node_modules']);

export function isTestFilePath(filePath) {
  return /(?:^|\/)[^/]+\.(?:spec|test)\.(?:[cm]?[jt]sx?)$/u.test(filePath);
}

function sanitizeContentForPatternMatch(content) {
  let result = '';
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let inTemplateLiteral = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let index = 0; index < content.length; index += 1) {
    const current = content[index];
    const next = content[index + 1];
    const previous = content[index - 1];

    if (inLineComment) {
      result += current === '\n' ? '\n' : ' ';

      if (current === '\n') {
        inLineComment = false;
      }

      continue;
    }

    if (inBlockComment) {
      if (current === '*' && next === '/') {
        result += '  ';
        inBlockComment = false;
        index += 1;
        continue;
      }

      result += current === '\n' ? '\n' : ' ';
      continue;
    }

    if (!inDoubleQuote && !inTemplateLiteral && current === "'" && previous !== '\\') {
      if (
        !inSingleQuote &&
        content.slice(index + 1, index + 5) === 'only' &&
        content[index + 5] === current
      ) {
        result += content.slice(index, index + 6);
        index += 5;
        continue;
      }

      inSingleQuote = !inSingleQuote;
      result += ' ';
      continue;
    }

    if (!inSingleQuote && !inTemplateLiteral && current === '"' && previous !== '\\') {
      if (
        !inDoubleQuote &&
        content.slice(index + 1, index + 5) === 'only' &&
        content[index + 5] === current
      ) {
        result += content.slice(index, index + 6);
        index += 5;
        continue;
      }

      inDoubleQuote = !inDoubleQuote;
      result += ' ';
      continue;
    }

    if (!inSingleQuote && !inDoubleQuote && current === '`' && previous !== '\\') {
      inTemplateLiteral = !inTemplateLiteral;
      result += ' ';
      continue;
    }

    if (!inSingleQuote && !inDoubleQuote && !inTemplateLiteral && current === '/' && next === '/') {
      result += '  ';
      inLineComment = true;
      index += 1;
      continue;
    }

    if (!inSingleQuote && !inDoubleQuote && !inTemplateLiteral && current === '/' && next === '*') {
      result += '  ';
      inBlockComment = true;
      index += 1;
      continue;
    }

    result += inSingleQuote || inDoubleQuote || inTemplateLiteral ? ' ' : current;
  }

  return result;
}

function lineNumberFromIndex(content, index) {
  return content.slice(0, index + 1).split('\n').length;
}

export function collectFocusedTestViolations(files) {
  return files.flatMap(({ path: filePath, content }) => {
    if (!isTestFilePath(filePath)) {
      return [];
    }

    const searchableContent = sanitizeContentForPatternMatch(content);

    return FOCUSED_TEST_PATTERNS.flatMap(({ label, regex }) =>
      Array.from(searchableContent.matchAll(regex), (match) => {
        const matchText = match[0] ?? '';
        const lineAnchorOffset =
          label === '.only' ? Math.max(matchText.indexOf('.only'), matchText.indexOf('[')) : 0;

        return {
          filePath,
          line: lineNumberFromIndex(searchableContent, (match.index ?? 0) + lineAnchorOffset),
          pattern: label,
        };
      }),
    ).sort((left, right) => left.line - right.line);
  });
}

async function collectTestFiles(rootDir, currentDir = rootDir) {
  const entries = await readdir(currentDir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRECTORIES.has(entry.name)) {
        continue;
      }

      files.push(...(await collectTestFiles(rootDir, path.join(currentDir, entry.name))));
      continue;
    }

    const absolutePath = path.join(currentDir, entry.name);
    // Normalize to POSIX separators so reported paths (and isTestFilePath's `/`-anchored regex)
    // are identical on every platform; on Linux this is a no-op.
    const relativePath = path.relative(rootDir, absolutePath).split(path.sep).join('/');

    if (!isTestFilePath(relativePath)) {
      continue;
    }

    files.push({
      path: relativePath,
      content: await readFile(absolutePath, 'utf8'),
    });
  }

  return files;
}

export async function checkFocusedTests(rootDir) {
  const files = await collectTestFiles(rootDir);

  return collectFocusedTestViolations(files);
}

async function main() {
  const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
  const repositoryRoot = path.resolve(scriptDirectory, '..');
  const violations = await checkFocusedTests(repositoryRoot);

  if (violations.length === 0) {
    console.log('Focused test check passed.');
    return;
  }

  console.error('Focused test check failed. Remove committed focused tests:');

  for (const violation of violations) {
    console.error(`- ${violation.filePath}:${violation.line} (${violation.pattern})`);
  }

  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
