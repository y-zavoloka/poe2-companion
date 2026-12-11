const fs = require('node:fs');
const path = require('node:path');

const sections = ['defaults', 'builds', 'themes', 'rules', 'scenarios'];

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`${file}: ${error.message}`, { cause: error });
  }
}

function readConfig(directory = __dirname) {
  const config = Object.fromEntries(sections.map((name) => [name, readJson(path.join(directory, `${name}.json`))]));
  const families = path.join(directory, 'currencyFamilies.json');
  if (fs.existsSync(families)) config.currencyFamilies = readJson(families);
  return config;
}

module.exports = { readConfig, readJson };
