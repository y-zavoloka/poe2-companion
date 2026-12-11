const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { compile } = require('./src/engine.js');
const { readConfig, readJson } = require('./config/load.cjs');

const usage = `node generate.cjs [параметри]

  --profile <start|maps>  Режим фільтра.
  --build <id>             Профіль з config/builds.json.
  --theme <id>             Палітра з config/themes.json.
  --map-tier <1–15>         Робочий тир Waystones у режимі maps.
  --silent                 Вимкнути звукові сповіщення фільтра.
  --config <файл>          Один JSON, експортований з браузерного прев’ю.
  --config-dir <папка>     Папка з п’ятьма файлами конфігурації.
  --out <шлях>             Записати .filter за цим шляхом. Типово в dist/.
  --help                   Показати довідку.
`;

function main() {
  const { values } = parseArgs({
    options: {
      profile: { type: 'string' },
      build: { type: 'string' },
      theme: { type: 'string' },
      'map-tier': { type: 'string' },
      silent: { type: 'boolean' },
      config: { type: 'string' },
      'config-dir': { type: 'string' },
      out: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    process.stdout.write(usage);
    return;
  }
  if (values.config && values['config-dir']) throw new Error('Оберіть --config або --config-dir.');

  const data = values.config ? readJson(path.resolve(values.config)) : readConfig(values['config-dir']);
  const overrides = {};
  for (const name of ['profile', 'build', 'theme']) if (values[name] !== undefined) overrides[name] = values[name];
  if (values['map-tier'] !== undefined) {
    if (!/^\d+$/.test(values['map-tier'])) throw new Error('--map-tier потребує цілого числа.');
    overrides.mapTier = Number(values['map-tier']);
  }
  if (values.silent) overrides.audio = false;

  const { options, rules, text } = compile(data, overrides);
  const safeName = [options.profile, options.build, options.theme].join('-').replace(/[^a-z0-9_-]+/gi, '-');
  const output = values.out ? path.resolve(values.out) : path.join(__dirname, 'dist', `${safeName}.filter`);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, text, 'utf8');
  console.log(`${path.relative(process.cwd(), output)} (${rules.length} правил)`);
}

try {
  main();
} catch (error) {
  console.error(`Генерація не вдалася. ${error.message}`);
  process.exitCode = 1;
}
