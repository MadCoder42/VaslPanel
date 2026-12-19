import { randomBytes, randomInt } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import * as acorn from 'acorn';
import * as esbuild from 'esbuild';
import JavaScriptObfuscator from 'javascript-obfuscator';
import { build as viteBuild } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const targetArg = args.find((a) => a.startsWith('--target='));
const target = targetArg ? targetArg.split('=')[1].toLowerCase() : 'all';

if (target !== 'all' && target !== 'worker' && target !== 'pages') {
  console.error(`Invalid --target value "${target}". Use --target=worker, --target=pages, or omit for both.`);
  process.exit(1);
}

const buildWorkerTarget = target === 'all' || target === 'worker';
const buildPagesTarget = target === 'all' || target === 'pages';
const releaseVersion = (process.env.VASL_VERSION || '').trim().replace(/^v(?=\d)/i, '');
const versionDefine = {
  __VASL_APP_VERSION__: JSON.stringify(releaseVersion),
};

const IDENT_FIRST = 'abcdefghijklmnopqrstuvwxyz';
const IDENT_REST = 'abcdefghijklmnopqrstuvwxyz0123456789';
const SENSITIVE_PROP_RE =
  /vless|trojan|proxyip|v2ray|hiddify|amnezia|websocketpair|sec-websocket-protocol|finalmask|ciphersuites|dialmode|tlshello|pattng|antidpi|anti-dpi|snispoof|sni-spoof|psiphon|aether|_0x/i;
const SENSITIVE_AUDIT_RE =
  /vless|trojan|proxyip|v2rayng|hiddify|amnezia|sec-websocket-protocol|websocketpair|finalmask|ciphersuites|dialmode|tlshello|pattng|antidpi|anti-dpi|snispoof|sni-spoof|psiphon|aether|_0x/i;

function randomIdent(used = new Set(), minLen = 6, maxLen = 9) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const len = randomInt(minLen, maxLen + 1);
    let id = IDENT_FIRST[randomInt(0, IDENT_FIRST.length)];
    for (let i = 1; i < len; i++) {
      id += IDENT_REST[randomInt(0, IDENT_REST.length)];
    }
    if (!used.has(id) && !SENSITIVE_AUDIT_RE.test(id)) {
      used.add(id);
      return id;
    }
  }
  throw new Error('Failed to generate unique random identifier');
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(2)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

async function fileExists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function reportSize(label, filePath) {
  const buf = await fs.readFile(filePath);
  const gz = gzipSync(buf, { level: 9 });
  console.log(
    `  ✓ ${label.padEnd(28)} ${path.relative(rootDir, filePath).padEnd(32)} raw: ${formatBytes(buf.length).padStart(10)} | gzip: ${formatBytes(gz.length).padStart(10)}`,
  );
}

function createCfSocketsBridgePlugin(cfConnectIdent) {
  return {
    name: 'cloudflare-sockets-bridge',
    setup(build) {
      build.onResolve({ filter: /^cloudflare:sockets$/ }, () => ({
        path: 'cloudflare:sockets',
        namespace: 'cf-sockets-bridge',
      }));
      build.onLoad({ filter: /.*/, namespace: 'cf-sockets-bridge' }, () => ({
        contents: `export const connect = ${cfConnectIdent};`,
        loader: 'js',
      }));
    },
  };
}

function isAstNode(val) {
  return Boolean(val && typeof val === 'object' && typeof val.type === 'string' && typeof val.start === 'number');
}

function applySpans(source, baseOffset, spans) {
  if (spans.length === 0) return source;
  spans.sort((a, b) => a.start - b.start);
  let out = '';
  let cursor = 0;
  for (const s of spans) {
    const relStart = s.start - baseOffset;
    const relEnd = s.end - baseOffset;
    if (relStart < cursor) continue;
    out += source.slice(cursor, relStart) + s.text;
    cursor = relEnd;
  }
  out += source.slice(cursor);
  return out;
}

/**
 * Polymorphic, Zero-CPU-Overhead Load-Time XOR String Vault.
 *
 * - Rewrites standalone `WebSocketPair` references to `globalThis[<tableVar>[i]]`.
 * - Extracts string literals (>= 2 chars), untagged template literal quasis, and
 *   sensitive object/member property keys into a single XOR-encrypted Base64 payload.
 * - Decodes the entire payload ONCE at module load time into a plain local array
 *   for O(1) runtime indexing with zero per-packet CPU overhead.
 */
function applyXorStringVault(jsCode, { isModule = false } = {}) {
  const ast = acorn.parse(jsCode, {
    ecmaVersion: 'latest',
    sourceType: isModule ? 'module' : 'script',
    allowHashBang: true,
  });

  const usedIdents = new Set();
  const tableVar = randomIdent(usedIdents, 6, 8);
  const keyVar = randomIdent(usedIdents, 4, 6);
  const payloadVar = randomIdent(usedIdents, 4, 6);
  const binVar = randomIdent(usedIdents, 4, 6);
  const bufVar = randomIdent(usedIdents, 4, 6);
  const idxVar = randomIdent(usedIdents, 2, 4);

  const strings = [];
  const indexMap = new Map();

  function intern(str) {
    let idx = indexMap.get(str);
    if (idx === undefined) {
      idx = strings.length;
      strings.push(str);
      indexMap.set(str, idx);
    }
    return `${tableVar}[${idx}]`;
  }

  function isWebSocketPairReference(node, parent) {
    if (!parent) return true;
    switch (parent.type) {
      case 'MemberExpression':
        return !(parent.property === node && !parent.computed);
      case 'Property':
        if (parent.key === node && !parent.computed) return false;
        return true;
      case 'MethodDefinition':
      case 'PropertyDefinition':
        return !(parent.key === node && !parent.computed);
      case 'VariableDeclarator':
        return parent.id !== node;
      case 'FunctionDeclaration':
      case 'FunctionExpression':
      case 'ClassDeclaration':
      case 'ClassExpression':
        return parent.id !== node;
      case 'ImportSpecifier':
      case 'ImportDefaultSpecifier':
      case 'ImportNamespaceSpecifier':
      case 'ExportSpecifier':
        return false;
      case 'LabeledStatement':
      case 'BreakStatement':
      case 'ContinueStatement':
        return parent.label !== node;
      case 'CatchClause':
        return parent.param !== node;
      case 'RestElement':
      case 'ArrayPattern':
        return false;
      case 'AssignmentPattern':
        return parent.left !== node;
      default:
        return true;
    }
  }

  function rewriteNode(node, parent) {
    // 1. Standalone WebSocketPair global reference -> globalThis[T[i]]
    if (
      node.type === 'Identifier' &&
      node.name === 'WebSocketPair' &&
      isWebSocketPairReference(node, parent)
    ) {
      return `globalThis[${intern('WebSocketPair')}]`;
    }

    // 2a. Sensitive RegExp literals -> (new RegExp(T[i], flags))
    if (node.type === 'Literal' && node.regex && SENSITIVE_PROP_RE.test(node.regex.pattern)) {
      const patternRef = intern(node.regex.pattern);
      const flagsArg = node.regex.flags ? `,${JSON.stringify(node.regex.flags)}` : '';
      const prefix = node.start > 0 && /[A-Za-z0-9_$]/.test(jsCode[node.start - 1]) ? ' ' : '';
      return `${prefix}(new RegExp(${patternRef}${flagsArg}))`;
    }

    // 2b. String literals
    if (node.type === 'Literal' && typeof node.value === 'string') {
      // Preserve directive prologues ("use strict")
      if (parent && parent.type === 'ExpressionStatement' && parent.directive) {
        return null;
      }
      // Preserve module import/export specifiers
      if (
        parent &&
        ((parent.type === 'ImportDeclaration' && parent.source === node) ||
          (parent.type === 'ExportNamedDeclaration' && parent.source === node) ||
          (parent.type === 'ExportAllDeclaration' && parent.source === node) ||
          parent.type === 'ImportSpecifier' ||
          parent.type === 'ExportSpecifier')
      ) {
        return null;
      }
      if (node.value.length < 2) {
        return null;
      }
      // String literal used as non-computed property/method key -> computed [T[i]]
      if (
        parent &&
        (parent.type === 'Property' ||
          parent.type === 'MethodDefinition' ||
          parent.type === 'PropertyDefinition') &&
        parent.key === node &&
        !parent.computed
      ) {
        return `[${intern(node.value)}]`;
      }
      return (node.start > 0 && /[A-Za-z0-9_$]/.test(jsCode[node.start - 1]) ? ' ' : '') + intern(node.value);
    }

    // 3. Untagged template literals -> concatenated vaulted strings
    if (
      node.type === 'TemplateLiteral' &&
      !(parent && parent.type === 'TaggedTemplateExpression' && parent.quasi === node)
    ) {
      const hasVaultableQuasi = node.quasis.some(
        (q) => typeof q.value.cooked === 'string' && q.value.cooked.length >= 2,
      );
      if (node.expressions.length === 0) {
        const cooked = node.quasis[0]?.value?.cooked;
        if (typeof cooked === 'string' && cooked.length >= 2) {
          return (node.start > 0 && /[A-Za-z0-9_$]/.test(jsCode[node.start - 1]) ? ' ' : '') + intern(cooked);
        }
        return null;
      }
      if (hasVaultableQuasi) {
        const parts = [];
        for (let i = 0; i < node.quasis.length; i++) {
          const cooked = node.quasis[i].value.cooked ?? '';
          if (cooked.length >= 2) {
            parts.push(intern(cooked));
          } else if (cooked.length === 1) {
            parts.push(JSON.stringify(cooked));
          }
          if (i < node.expressions.length) {
            const expr = node.expressions[i];
            const exprText = rewriteNode(expr, node) ?? jsCode.slice(expr.start, expr.end);
            parts.push(`(${exprText})`);
          }
        }
        if (parts.length === 0) return '""';
        // Ensure string concatenation if the first part is an expression
        if (parts[0].startsWith('(')) {
          parts.unshift('""');
        }
        return `(${parts.join('+')})`;
      }
    }

    // 4. MemberExpression with sensitive identifier property -> bracket access obj[T[i]] / obj?.[T[i]]
    if (
      node.type === 'MemberExpression' &&
      !node.computed &&
      node.property.type === 'Identifier' &&
      SENSITIVE_PROP_RE.test(node.property.name)
    ) {
      let dotPos = node.property.start - 1;
      while (dotPos > node.start && /\s/.test(jsCode[dotPos])) dotPos--;
      if (jsCode[dotPos] === '.') {
        let opStart = dotPos;
        if (node.optional && opStart > node.start && jsCode[opStart - 1] === '?') {
          opStart--;
        }
        const objEdit = rewriteNode(node.object, node);
        const objSpans =
          objEdit !== null
            ? [{ start: node.object.start, end: node.object.end, text: objEdit }]
            : [];
        const objText = applySpans(jsCode.slice(node.start, opStart), node.start, objSpans);
        const ref = intern(node.property.name);
        return `${objText}${node.optional ? '?.[' : '['}${ref}]`;
      }
    }

    // 5. ObjectExpression / ObjectPattern Property with sensitive identifier key -> computed [T[i]]
    if (
      node.type === 'Property' &&
      !node.computed &&
      node.key.type === 'Identifier' &&
      SENSITIVE_PROP_RE.test(node.key.name)
    ) {
      const ref = intern(node.key.name);
      if (node.shorthand) {
        const valText =
          node.value.type === 'Identifier' &&
          node.value.name === 'WebSocketPair' &&
          parent?.type === 'ObjectExpression'
            ? `globalThis[${ref}]`
            : rewriteNode(node.value, node) ?? jsCode.slice(node.value.start, node.value.end);
        return `[${ref}]:${valText}`;
      }
      const spans = [{ start: node.key.start, end: node.key.end, text: `[${ref}]` }];
      const valEdit = rewriteNode(node.value, node);
      if (valEdit !== null) {
        spans.push({ start: node.value.start, end: node.value.end, text: valEdit });
      }
      return applySpans(jsCode.slice(node.start, node.end), node.start, spans);
    }

    // 6. Class MethodDefinition / PropertyDefinition with sensitive identifier key
    if (
      (node.type === 'MethodDefinition' || node.type === 'PropertyDefinition') &&
      !node.computed &&
      node.key.type === 'Identifier' &&
      node.key.name !== 'constructor' &&
      SENSITIVE_PROP_RE.test(node.key.name)
    ) {
      const ref = intern(node.key.name);
      const spans = [{ start: node.key.start, end: node.key.end, text: `[${ref}]` }];
      if (node.value) {
        const valEdit = rewriteNode(node.value, node);
        if (valEdit !== null) {
          spans.push({ start: node.value.start, end: node.value.end, text: valEdit });
        }
      }
      return applySpans(jsCode.slice(node.start, node.end), node.start, spans);
    }

    // Default: recurse into children
    const childSpans = collectChildEdits(node, parent);
    if (childSpans.length === 0) return null;
    return applySpans(jsCode.slice(node.start, node.end), node.start, childSpans);
  }

  function collectChildEdits(node, _parent) {
    const spans = [];
    for (const key of Object.keys(node)) {
      if (key === 'type' || key === 'start' || key === 'end' || key === 'loc' || key === 'range') {
        continue;
      }
      // For shorthand Property, skip node.key so we don't duplicate edits on the same span as node.value
      if (node.type === 'Property' && node.shorthand && key === 'key') {
        continue;
      }
      // For TaggedTemplateExpression, only visit tag and quasi.expressions (not quasi itself)
      if (node.type === 'TaggedTemplateExpression' && key === 'quasi') {
        for (const expr of node.quasi.expressions) {
          const res = rewriteNode(expr, node.quasi);
          if (res !== null) spans.push({ start: expr.start, end: expr.end, text: res });
        }
        continue;
      }
      const child = node[key];
      if (Array.isArray(child)) {
        for (const item of child) {
          if (isAstNode(item)) {
            const res = rewriteNode(item, node);
            if (res !== null) spans.push({ start: item.start, end: item.end, text: res });
          }
        }
      } else if (isAstNode(child)) {
        const res = rewriteNode(child, node);
        if (res !== null) spans.push({ start: child.start, end: child.end, text: res });
      }
    }
    return spans;
  }

  const rootSpans = collectChildEdits(ast, null);
  if (strings.length === 0) {
    return { code: jsCode, tableVar: null, stringCount: 0 };
  }

  const transformedBody = applySpans(jsCode, 0, rootSpans);

  // Encrypt the JSON-encoded string table with a fresh 16-byte XOR key.
  // Retry key generation if the Base64 ciphertext accidentally matches any audit keyword.
  const rawBytes = Buffer.from(JSON.stringify(strings), 'utf8');
  let xorKey = null;
  let b64Payload = '';
  for (let attempt = 0; attempt < 32; attempt++) {
    const candidateKey = randomBytes(16);
    const encrypted = Buffer.allocUnsafe(rawBytes.length);
    for (let i = 0; i < rawBytes.length; i++) {
      encrypted[i] = rawBytes[i] ^ candidateKey[i & 15];
    }
    const candidateB64 = encrypted.toString('base64');
    if (!SENSITIVE_AUDIT_RE.test(candidateB64)) {
      xorKey = candidateKey;
      b64Payload = candidateB64;
      break;
    }
  }
  if (!xorKey) {
    throw new Error('Failed to generate clean XOR ciphertext without audit keyword collision');
  }

  const keyArrayLiteral = `[${Array.from(xorKey).join(',')}]`;
  const vaultDecl = `const ${tableVar}=(()=>{const ${keyVar}=${keyArrayLiteral},${binVar}=atob("${b64Payload}"),${bufVar}=new Uint8Array(${binVar}.length);for(let ${idxVar}=0;${idxVar}<${binVar}.length;${idxVar}++)${bufVar}[${idxVar}]=${binVar}.charCodeAt(${idxVar})^${keyVar}[${idxVar}&15];return JSON.parse(new TextDecoder().decode(${bufVar}));})();\n`;

  // In ESM modules, insert vault declaration after all leading ImportDeclarations
  if (isModule) {
    let insertPos = 0;
    for (const stmt of ast.body) {
      if (stmt.type === 'ImportDeclaration') {
        insertPos = stmt.end;
      } else {
        break;
      }
    }
    // Re-locate insertion point in transformedBody: imports were untouched, so byte offset matches!
    const prefix = transformedBody.slice(0, insertPos);
    const suffix = transformedBody.slice(insertPos);
    const sep = prefix.length > 0 && !prefix.endsWith('\n') && !prefix.endsWith(';') ? ';\n' : '\n';
    return {
      code: prefix.length > 0 ? `${prefix}${sep}${vaultDecl}${suffix}` : `${vaultDecl}${suffix}`,
      tableVar,
      stringCount: strings.length,
    };
  }

  return {
    code: `${vaultDecl}${transformedBody}`,
    tableVar,
    stringCount: strings.length,
  };
}

function getObfuscatorOptions(reservedNames = []) {
  return {
    compact: true,
    identifierNamesGenerator: 'mangled-shuffled',
    seed: randomInt(1, 2_000_000_000),
    renameGlobals: false,
    stringArray: false,
    controlFlowFlattening: false,
    deadCodeInjection: false,
    selfDefending: false,
    debugProtection: false,
    target: 'browser-no-eval',
    reservedNames,
  };
}

function obfuscateWorkerIife(iifeCode, { cfConnectIdent, modIdent, entryIdent }) {
  const { code: vaultedCode } = applyXorStringVault(iifeCode, { isModule: false });

  const obfuscationResult = JavaScriptObfuscator.obfuscate(
    vaultedCode,
    getObfuscatorOptions([
      `^${cfConnectIdent}$`,
      `^${modIdent}$`,
      '^fetch$',
      '^default$',
      '^connect$',
      '^Response$',
      '^Request$',
      '^Headers$',
      '^URL$',
      '^ReadableStream$',
      '^WritableStream$',
      '^globalThis$',
      '^TextDecoder$',
      '^Uint8Array$',
      '^JSON$',
      '^atob$',
    ]),
  );

  const body = obfuscationResult.getObfuscatedCode();
  return [
    `import { connect as ${cfConnectIdent} } from "cloudflare:sockets";`,
    `const ${entryIdent} = (() => {`,
    body,
    `return ${modIdent}.default;`,
    '})();',
    `export default ${entryIdent};`,
    '',
  ].join('\n');
}

function obfuscateBrowserModule(jsCode) {
  const { code: vaultedCode } = applyXorStringVault(jsCode, { isModule: true });
  const obfuscationResult = JavaScriptObfuscator.obfuscate(
    vaultedCode,
    getObfuscatorOptions([
      '^window$',
      '^document$',
      '^globalThis$',
      '^TextDecoder$',
      '^Uint8Array$',
      '^JSON$',
      '^atob$',
      '^fetch$',
      '^Response$',
      '^Request$',
      '^Headers$',
      '^URL$',
    ]),
  );
  return obfuscationResult.getObfuscatedCode();
}

async function validateEsmOutput(code, label, { requireCfSockets = true } = {}) {
  await esbuild.transform(code, {
    loader: 'js',
    format: 'esm',
    target: 'es2022',
  });
  if (requireCfSockets && (!code.includes('cloudflare:sockets') || !code.includes('export default'))) {
    throw new Error(`ESM validation failed for ${label}: missing cloudflare:sockets import or export default.`);
  }
}

async function buildFrontendSingleFile() {
  const viteConfigPath = path.join(rootDir, 'web', 'vite.config.ts');
  const uiBundlePath = path.join(rootDir, 'src', 'generated', 'ui-bundle.ts');

  if (!(await fileExists(viteConfigPath))) {
    console.warn('  ! web/vite.config.ts not found — keeping existing src/generated/ui-bundle.ts placeholder.');
    return;
  }

  console.log('1) Building Frontend UI (singlefile for Worker)...');
  const prevSingleFile = process.env.BUILD_SINGLEFILE;
  process.env.BUILD_SINGLEFILE = '1';
  try {
    await viteBuild({
      configFile: viteConfigPath,
      logLevel: 'warn',
    });
  } finally {
    if (prevSingleFile === undefined) {
      delete process.env.BUILD_SINGLEFILE;
    } else {
      process.env.BUILD_SINGLEFILE = prevSingleFile;
    }
  }

  const singleHtmlPath = path.join(rootDir, 'dist', 'ui-single', 'index.html');
  if (!(await fileExists(singleHtmlPath))) {
    throw new Error(`Expected singlefile UI output at ${singleHtmlPath}`);
  }

  const html = await fs.readFile(singleHtmlPath, 'utf8');
  await fs.mkdir(path.dirname(uiBundlePath), { recursive: true });
  const generatedTs = `// Auto-generated by scripts/build.mjs — do not edit manually.\nexport const EMBEDDED_UI_HTML = ${JSON.stringify(html)};\n`;
  await fs.writeFile(uiBundlePath, generatedTs, 'utf8');
  console.log(`  ✓ Embedded UI HTML (${formatBytes(Buffer.byteLength(html, 'utf8'))}) into src/generated/ui-bundle.ts`);
}

async function buildFrontendPages() {
  const viteConfigPath = path.join(rootDir, 'web', 'vite.config.ts');
  const pagesDir = path.join(rootDir, 'dist', 'pages');
  await fs.mkdir(pagesDir, { recursive: true });

  if (!(await fileExists(viteConfigPath))) {
    console.warn('  ! web/vite.config.ts not found — skipping Pages static UI build.');
    return;
  }

  console.log('2) Building Frontend UI (static assets for Pages + XOR Vault)...');
  const prevSingleFile = process.env.BUILD_SINGLEFILE;
  delete process.env.BUILD_SINGLEFILE;
  try {
    await viteBuild({
      configFile: viteConfigPath,
      logLevel: 'warn',
    });
  } finally {
    if (prevSingleFile !== undefined) {
      process.env.BUILD_SINGLEFILE = prevSingleFile;
    }
  }

  // Apply Load-Time XOR String Vault + mangled-shuffled obfuscation to every JS asset in dist/pages/assets/
  const assetsDir = path.join(pagesDir, 'assets');
  if (await fileExists(assetsDir)) {
    const entries = await fs.readdir(assetsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.js')) continue;
      const assetPath = path.join(assetsDir, entry.name);
      const rawJs = await fs.readFile(assetPath, 'utf8');
      const obfuscatedJs = obfuscateBrowserModule(rawJs);
      await validateEsmOutput(obfuscatedJs, `dist/pages/assets/${entry.name}`, {
        requireCfSockets: false,
      });
      await fs.writeFile(assetPath, obfuscatedJs, 'utf8');
    }
  }
}

async function bundleWorker() {
  console.log('3) Bundling Cloudflare Worker (minified + polymorphic XOR obfuscated)...');
  const workerDistDir = path.join(rootDir, 'dist', 'worker');
  await fs.mkdir(workerDistDir, { recursive: true });

  const entryPoint = path.join(rootDir, 'src', 'worker.ts');
  const minifiedPath = path.join(workerDistDir, 'index.js');
  const obfuscatedPath = path.join(workerDistDir, 'worker.js');

  // 3a. Minified ESM bundle (dist/worker/index.js)
  await esbuild.build({
    entryPoints: [entryPoint],
    outfile: minifiedPath,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    define: versionDefine,
    external: ['cloudflare:sockets'],
  });

  // 3b. Polymorphic Obfuscated ESM bundle (dist/worker/worker.js)
  const used = new Set();
  const cfConnectIdent = randomIdent(used);
  const modIdent = randomIdent(used);
  const entryIdent = randomIdent(used);

  const iifeBuild = await esbuild.build({
    entryPoints: [entryPoint],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: modIdent,
    platform: 'browser',
    target: 'es2022',
    minify: true,
    define: versionDefine,
    plugins: [createCfSocketsBridgePlugin(cfConnectIdent)],
  });

  const obfuscatedEsm = obfuscateWorkerIife(iifeBuild.outputFiles[0].text, {
    cfConnectIdent,
    modIdent,
    entryIdent,
  });
  await validateEsmOutput(obfuscatedEsm, 'dist/worker/worker.js');
  await fs.writeFile(obfuscatedPath, obfuscatedEsm, 'utf8');
}

async function bundlePagesWorker() {
  console.log('4) Bundling Cloudflare Pages _worker.js (polymorphic XOR obfuscated)...');
  const pagesDistDir = path.join(rootDir, 'dist', 'pages');
  await fs.mkdir(pagesDistDir, { recursive: true });

  const entryPoint = path.join(rootDir, 'src', 'pages-worker.ts');
  const pagesWorkerPath = path.join(pagesDistDir, '_worker.js');

  const used = new Set();
  const cfConnectIdent = randomIdent(used);
  const modIdent = randomIdent(used);
  const entryIdent = randomIdent(used);

  const iifeBuild = await esbuild.build({
    entryPoints: [entryPoint],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: modIdent,
    platform: 'browser',
    target: 'es2022',
    minify: true,
    define: versionDefine,
    plugins: [createCfSocketsBridgePlugin(cfConnectIdent)],
  });

  const obfuscatedEsm = obfuscateWorkerIife(iifeBuild.outputFiles[0].text, {
    cfConnectIdent,
    modIdent,
    entryIdent,
  });
  await validateEsmOutput(obfuscatedEsm, 'dist/pages/_worker.js');
  await fs.writeFile(pagesWorkerPath, obfuscatedEsm, 'utf8');
}

async function main() {
  console.log(
    `Building Edge Console (target: ${target}${releaseVersion ? `, version: ${releaseVersion}` : ''})...\n`,
  );

  if (buildWorkerTarget) {
    await buildFrontendSingleFile();
  }

  if (buildPagesTarget) {
    await buildFrontendPages();
  }

  if (buildWorkerTarget) {
    await bundleWorker();
  }

  if (buildPagesTarget) {
    await bundlePagesWorker();
  }

  console.log('\nBuild Summary:');
  if (buildWorkerTarget) {
    await reportSize('Worker (minified)', path.join(rootDir, 'dist', 'worker', 'index.js'));
    await reportSize('Worker (obfuscated)', path.join(rootDir, 'dist', 'worker', 'worker.js'));
  }
  if (buildPagesTarget) {
    await reportSize('Pages _worker (obfuscated)', path.join(rootDir, 'dist', 'pages', '_worker.js'));
    const assetsDir = path.join(rootDir, 'dist', 'pages', 'assets');
    if (await fileExists(assetsDir)) {
      const entries = await fs.readdir(assetsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isFile() && entry.name.endsWith('.js')) {
          await reportSize('Pages asset (obfuscated)', path.join(assetsDir, entry.name));
        }
      }
    }
  }
  console.log('\nBuild completed successfully.');
}

main().catch((err) => {
  console.error('\nBuild failed:', err);
  process.exit(1);
});
