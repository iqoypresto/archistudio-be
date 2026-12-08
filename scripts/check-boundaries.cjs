const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../src');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]);
function workspace(parts) {
  if (parts[0] !== 'workspaces') return null;
  if (parts[1] === 'office') return 'office';
  return parts[1] === 'fields' && ['supervisor', 'site-manager'].includes(parts[2]) ? parts[2] : null;
}
const failures = [];
for (const file of walk(root).filter((value) => value.endsWith('.ts'))) {
  const parts = path.relative(root, file).split(path.sep);
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  function inspect(node) {
    const specifier = (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) ? node.moduleSpecifier
      : ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword ? node.arguments[0] : null;
    if (specifier && ts.isStringLiteral(specifier)) {
      const target = ts.resolveModuleName(specifier.text, file, { moduleResolution: ts.ModuleResolutionKind.NodeNext }, ts.sys).resolvedModule?.resolvedFileName;
      if (target?.startsWith(root + path.sep)) {
        const dest = path.relative(root, target).split(path.sep);
        const originWorkspace = workspace(parts), targetWorkspace = workspace(dest);
        const forbidden = parts[0] === 'core' && dest[0] !== 'core'
          || parts[0] === 'shared' && dest[0] === 'workspaces'
          || originWorkspace && targetWorkspace && originWorkspace !== targetWorkspace;
        if (forbidden) failures.push(`${path.relative(root, file)} -> ${path.relative(root, target)}`);
      }
    }
    ts.forEachChild(node, inspect);
  }
  inspect(source);
}
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
else console.log('Core, shared, Office, Supervisor and Site Manager boundaries passed.');
