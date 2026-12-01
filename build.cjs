const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const assets = {
  'jszip.min.js': 'jszip/dist/jszip.min.js',
  'pdf-lib.min.js': 'pdf-lib/dist/pdf-lib.min.js',
  'pdf.worker.min.js': 'pdfjs-dist/build/pdf.worker.min.js',
  'pdf.min.js': 'pdfjs-dist/build/pdf.min.js',
  'docx-preview.min.js': 'docx-preview/dist/docx-preview.min.js'
};
fs.mkdirSync(path.join(root, 'dist/vendor'), { recursive: true });
for (const [target, source] of Object.entries(assets)) {
  const installed = path.join(root, 'node_modules', source), bundled = path.join(root, 'dist/vendor', target);
  if (fs.existsSync(installed)) fs.copyFileSync(installed, bundled);
  else if (!fs.existsSync(bundled)) throw new Error('Missing vendor asset; run npm ci: ' + source);
}
let html = fs.readFileSync(path.join(root, 'dist/index.html'), 'utf8');
html = html.replace('<link rel="stylesheet" href="style.css">', () => '<style>' + fs.readFileSync(path.join(root, 'dist/style.css'), 'utf8') + '</style>');
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, name) => '<script>\n' + fs.readFileSync(path.join(root, 'dist', name), 'utf8').replace(/<\/script/gi, '<\\/script') + '\n</script>');
const licensePath = path.join(root, 'THIRD_PARTY_NOTICES.txt');
if (fs.existsSync(licensePath)) {
  const notices = fs.readFileSync(licensePath, 'utf8').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  html = html.replace('</body>', () => '<template id="third-party-notices"><pre>' + notices + '</pre></template></body>');
}
fs.writeFileSync(path.join(root, 'SignatureTool.html'), html);
console.log('Built offline single-file app: ' + (Buffer.byteLength(html) / 1024 / 1024).toFixed(2) + ' MB');
