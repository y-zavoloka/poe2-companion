const fs = require('node:fs');
const path = require('node:path');
const { readConfig } = require('./config/load.cjs');
const { validateData } = require('./src/engine.js');

const source = (file) => fs.readFileSync(path.join(__dirname, 'src', file), 'utf8');

function script(js) {
  return `<script>\n${js.replace(/<\/script/gi, '<\\/script')}\n</script>`;
}

function build() {
  const data = readConfig();
  validateData(data);
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const blocks = {
    INLINE_STYLES: `<style>\n${source('ui.css')}\n</style>`,
    INLINE_DATA: script(`window.FILTER_DATA = ${json};`),
    INLINE_ENGINE: script(source('engine.js')),
    INLINE_UI: script(source('ui.js')),
  };
  const template = source('index.html');
  const replacements = new Set();
  const html = template.replace(/<!-- (INLINE_[A-Z]+) -->/g, (marker, key) => {
    if (!(key in blocks) || replacements.has(key)) throw new Error(`Невідомий або повторений маркер ${marker}.`);
    replacements.add(key);
    return blocks[key];
  });
  if (replacements.size !== Object.keys(blocks).length) throw new Error('У шаблоні бракує маркера для вбудовування файлів.');

  const output = path.join(__dirname, 'dist', 'index.html');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, html, 'utf8');
  console.log(path.relative(process.cwd(), output));
}

try {
  build();
} catch (error) {
  console.error(`Прев’ю не зібрано. ${error.message}`);
  process.exitCode = 1;
}
