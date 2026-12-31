import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';
import { skipUserAIMemoryWrite } from '../lib/aiMemoryWrites';

const root = process.cwd();
const WRITES = new Set(['insert', 'update', 'upsert', 'delete']);
const READS = new Set(['select', 'eq', 'neq', 'in', 'is', 'match', 'filter', 'maybeSingle', 'single', 'order', 'limit', 'gt', 'gte', 'lt', 'lte', 'abortSignal']);

function clientFiles(): string[] {
  const tracked = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 })
    .split('\0').filter(Boolean);
  return tracked.filter(f => /\.(ts|tsx|js|jsx|mjs|cjs|html)$/.test(f)
    && !f.startsWith('tests/') && !f.startsWith('__tests__/') && !/\.(test|spec)\./.test(f)
    && (!f.startsWith('supabase/') || f.startsWith('supabase/functions/_shared/') && importedByClient.has(f))
    && fs.existsSync(path.join(root, f)));
}

const importedByClient = new Set<string>();
function findSharedClientImports(files: string[]) {
  const resolve = (from: string, spec: string) => {
    if (!spec.startsWith('.') && !spec.startsWith('@/')) return null;
    const base = spec.startsWith('@/') ? spec.slice(2) : path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
    return ['', '.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx'].map(x => base + x).find(x => fs.existsSync(path.join(root, x)) && fs.statSync(path.join(root, x)).isFile()) ?? null;
  };
  const queue = files.filter(f => /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(f) && !f.startsWith('supabase/') && !f.startsWith('tests/') && fs.existsSync(path.join(root, f)));
  const seen = new Set(queue);
  while (queue.length) {
    const f = queue.pop()!;
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    if (!src.includes('supabase/functions') && !f.startsWith('supabase/functions/')) continue;
    for (const m of src.matchAll(/(?:from\s*|import\s*\(\s*|require\s*\(\s*)['"]([^'"]+)['"]/g)) {
      const target = resolve(f, m[1]);
      if (target && target.startsWith('supabase/functions/') && !seen.has(target)) {
        seen.add(target);
        importedByClient.add(target);
        queue.push(target);
      }
    }
  }
  return importedByClient;
}

function memoryWrites(file: string, src: string): string[] {
  const joinedLiterals = src.replace(/['"]\s*\+\s*['"]/g, '');
  if (!/user_ai_memory/i.test(src) && !/user_ai_memory/i.test(joinedLiterals)) return [];
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') || file.endsWith('.jsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const problems: string[] = [];
  const line = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const report = (n: ts.Node, why: string) => problems.push(file + ':' + line(n) + ' ' + why);

  // Follow a table query through chained calls. Only known read operations are allowed.
  const inspectChain = (start: ts.Node) => {
    let node: ts.Node = start;
    while (node.parent) {
      let parent = node.parent;
      if (ts.isParenthesizedExpression(parent) || ts.isAsExpression(parent) || ts.isNonNullExpression(parent) || ts.isSatisfiesExpression(parent)) {
        node = parent;
        continue;
      }
      if (ts.isPropertyAccessExpression(parent) && parent.expression === node) {
        const name = parent.name.text;
        if (!READS.has(name)) {
          report(parent, (WRITES.has(name) ? 'writes' : 'unrecognized access') + ' user_ai_memory via ' + name);
        }
        node = parent.parent && ts.isCallExpression(parent.parent) && parent.parent.expression === parent ? parent.parent : parent;
        continue;
      }
      if (ts.isElementAccessExpression(parent) && parent.expression === node) {
        report(parent, 'dynamic access to user_ai_memory');
        return;
      }
      if (ts.isVariableDeclaration(parent) && parent.initializer === node && ts.isIdentifier(parent.name)) {
        const name = parent.name.text;
        let scope: ts.Node = parent;
        while (scope.parent && !ts.isFunctionLike(scope)) scope = scope.parent;
        const findUses = (n: ts.Node) => {
          if (ts.isIdentifier(n) && n.text === name && n !== (parent as ts.VariableDeclaration).name) {
            const p = n.parent;
            if (ts.isPropertyAccessExpression(p) && p.expression === n || ts.isElementAccessExpression(p) && p.expression === n) {
              // Avoid reprocessing deeper parts of the same chain.
              if (!(p.expression !== n)) inspectChain(n);
            } else if (ts.isAwaitExpression(p) || ts.isReturnStatement(p)) {
              // Awaiting or returning a query does not itself write.
            } else if (ts.isBinaryExpression(p) && p.left === n && p.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
              report(n, 'reassigned user_ai_memory query');
            } else if (!ts.isPropertyAccessExpression(p)) {
              report(n, 'indirect user_ai_memory query');
            }
          }
          ts.forEachChild(n, findUses);
        };
        findUses(scope);
      }
      return;
    }
  };

  const visit = (n: ts.Node) => {
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n))
        && /user_ai_memory/i.test(n.text)) {
      // Type-only literals do not perform database operations.
      if (ts.isLiteralTypeNode(n.parent)) return;
      const call = n.parent;
      if (ts.isCallExpression(call) && call.arguments[0] === n
          && ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === 'from') {
        inspectChain(call);
        return;
      }
      if (ts.isCallExpression(call) && call.expression && ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === 'select') {
        // Embedded relationship read only.
        let statement: ts.Node = call;
        while (statement.parent && !ts.isStatement(statement.parent)) statement = statement.parent;
        if (/\.\s*(insert|update|upsert|delete)\s*\(/.test(statement.getText(sf))) report(n, 'write involving user_ai_memory');
        return;
      }
      if (ts.isVariableDeclaration(call) && call.initializer === n && ts.isIdentifier(call.name)) {
        const alias = call.name.text;
        let used = false;
        const findAlias = (a: ts.Node) => {
          if (ts.isIdentifier(a) && a.text === alias && a !== call.name) {
            used = true;
            const p = a.parent;
            if (ts.isCallExpression(p) && p.arguments[0] === a && ts.isPropertyAccessExpression(p.expression) && p.expression.name.text === 'from') {
              inspectChain(p);
            } else {
              report(a, 'indirect alias of user_ai_memory');
            }
          }
          ts.forEachChild(a, findAlias);
        };
        findAlias(sf);
        if (!used && ts.isVariableDeclarationList(call.parent) && !(call.parent.flags & ts.NodeFlags.Const)) report(n, 'alias of user_ai_memory');
        return;
      }
      report(n, 'indirect or SQL access to user_ai_memory');
    }
    // Split string constants such as 'user_ai_' + 'memory'.
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const flat = (x: ts.Node): string | null => {
        if (ts.isStringLiteral(x) || ts.isNoSubstitutionTemplateLiteral(x)) return x.text;
        if (ts.isParenthesizedExpression(x)) return flat(x.expression);
        if (ts.isBinaryExpression(x) && x.operatorToken.kind === ts.SyntaxKind.PlusToken) {
          const l = flat(x.left), r = flat(x.right);
          return l !== null && r !== null ? l + r : null;
        }
        return null;
      };
      const joined = flat(n);
      if (joined && /user_ai_memory/i.test(joined)) report(n, 'concatenated user_ai_memory reference');
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return problems;
}

describe('client user_ai_memory writes before Pi launch', () => {
  it('no client code inserts, updates, or upserts user_ai_memory', () => {
    const all = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 })
      .split('\0').filter(Boolean);
    findSharedClientImports(all);
    const files = [...new Set([...clientFiles(), ...importedByClient])];
    expect(files).toContain('components/RhomeAISheet.tsx');
    const problems = files.flatMap(f => memoryWrites(f, fs.readFileSync(path.join(root, f), 'utf8')));
    expect(problems).toEqual([]);
  });

  it.each([
    "supabase.from('user_ai_memory').insert({ user_id: 'u' });",
    'supabase.from("user_ai_memory").update({ memory_notes: [] }).eq("user_id", "u");',
    "supabase.from('user_ai_memory')\n .upsert({ user_id: 'u' });",
    "const t = 'user_ai_memory'; supabase.from(t).upsert({});",
    "const q = supabase.from('user_ai_memory'); q.insert({});",
    "supabase.from('user_ai_memory')[operation]({});",
    "fetch(url + '/rest/v1/user_ai_memory', { method: 'POST' });",
    "supabase.from('user_ai_' + 'memory').insert({});",
  ])('detects a forbidden write: %s', code => {
    expect(memoryWrites('example.ts', code).length).toBeGreaterThan(0);
  });

  it('allows read-only access', () => {
    expect(memoryWrites('example.ts', "async function f() { const { data } = await supabase.from('user_ai_memory').select('memory_notes').eq('user_id', 'u').maybeSingle(); return data; }")).toEqual([]);
    expect(memoryWrites('example.ts', "const t = 'user_ai_memory'; supabase.from(t).select('memory_notes');")).toEqual([]);
  });

  it('returns success without writing', async () => {
    await expect(skipUserAIMemoryWrite()).resolves.toEqual({ success: true });
  });
});
