(function (root, factory) {
  const engine = factory();
  if (typeof module === 'object' && module.exports) module.exports = engine;
  else root.FilterEngine = engine;
})(globalThis, function () {
  'use strict';

  const profiles = ['start', 'maps'];
  const textFields = ['Class', 'BaseType'];
  const booleanFields = ['Identified', 'Corrupted', 'Mirrored'];
  const numberFields = [
    'AreaLevel', 'ItemLevel', 'Width', 'Height', 'GemLevel', 'WaystoneTier',
    'StackSize', 'Sockets', 'Quality', 'UnidentifiedItemTier',
  ];
  const rank = { Normal: 0, Magic: 1, Rare: 2, Unique: 3 };
  const buildReferences = ['weaponClasses', 'gearClasses', 'focusBases'];
  const colours = ['Red', 'Green', 'Blue', 'Brown', 'White', 'Yellow', 'Cyan', 'Grey', 'Orange', 'Pink', 'Purple'];
  const shapes = ['Circle', 'Diamond', 'Hexagon', 'Square', 'Star', 'Triangle', 'Cross', 'Moon', 'Raindrop', 'Kite', 'Pentagon', 'UpsideDownHouse'];
  const compare = {
    '=': (a, b) => a === b,
    '==': (a, b) => a === b,
    '!=': (a, b) => a !== b,
    '>': (a, b) => a > b,
    '>=': (a, b) => a >= b,
    '<': (a, b) => a < b,
    '<=': (a, b) => a <= b,
  };

  const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  const isLabel = (value) => typeof value === 'string' && value.trim().length > 0;
  const isFilterText = (value) => isLabel(value) && !/["\\\x00-\x1f\x7f]/.test(value);
  const isHex = (value) => typeof value === 'string' && /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(value);
  const isInteger = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

  function requireValue(condition, message) {
    if (!condition) throw new Error(message);
  }

  function validateStyle(style, name) {
    requireValue(isObject(style), `Стиль ${name} має бути об’єктом.`);
    requireValue(isInteger(style.fontSize, 1, 45), `Стиль ${name} потребує fontSize від 1 до 45.`);
    for (const field of ['text', 'background', 'border']) {
      requireValue(isHex(style[field]), `Стиль ${name}.${field} потребує #RRGGBB або #RRGGBBAA.`);
    }
    if (style.sound !== undefined) {
      requireValue(isObject(style.sound) && isInteger(style.sound.id, 1, 16) && isInteger(style.sound.volume, 0, 300),
        `Стиль ${name} потребує звуку ID 1–16 і гучності 0–300.`);
    }
    if (style.icon !== undefined) {
      requireValue(isObject(style.icon) && isInteger(style.icon.size, 0, 2) && colours.includes(style.icon.color) && shapes.includes(style.icon.shape),
        `Стиль ${name} містить непідтримуваний значок мінімапи.`);
    }
    if (style.beam !== undefined) {
      requireValue(isObject(style.beam) && colours.includes(style.beam.color) &&
        (style.beam.temporary === undefined || typeof style.beam.temporary === 'boolean'),
      `Стиль ${name} містить непідтримуваний промінь.`);
    }
  }

  function validateCondition(condition, id) {
    requireValue(Array.isArray(condition) && condition.length === 3, `Умова в ${id} має вигляд [поле, оператор, значення].`);
    const [field, op, value] = condition;
    requireValue(typeof field === 'string' && typeof op === 'string' && own(compare, op), `Умова в ${id} має непідтримуване поле або оператор.`);

    if (textFields.includes(field)) {
      requireValue(['=', '==', '!='].includes(op), `${id}: ${field} підтримує =, == і !=.`);
      if (isObject(value)) {
        requireValue(buildReferences.some((name) => value.ref === `build.${name}`) && value.offset === undefined,
          `${id}: непідтримуване посилання для ${field}.`);
      } else {
        const names = Array.isArray(value) ? value : [value];
        requireValue(names.length > 0 && names.every(isFilterText), `${id}: ${field} потребує непорожніх назв предметів або класів.`);
      }
    } else if (numberFields.includes(field)) {
      if (isObject(value)) {
        requireValue(value.ref === 'mapTier' && (value.offset === undefined || isInteger(value.offset, -15, 15)),
          `${id}: числова умова підтримує посилання mapTier та цілий offset.`);
      } else {
        requireValue(isInteger(value, 0, 9999), `${id}: ${field} потребує невід’ємного цілого значення.`);
      }
    } else if (field === 'Rarity') {
      requireValue(typeof value === 'string' && own(rank, value), `${id}: невідома рідкісність ${value}.`);
    } else if (booleanFields.includes(field)) {
      requireValue(['=', '=='].includes(op) && typeof value === 'boolean', `${id}: ${field} потребує true або false.`);
    } else {
      throw new Error(`${id}: поле ${field} не підтримується.`);
    }
  }

  function validateOptions(data, options) {
    requireValue(isObject(options), 'Параметри генератора мають бути об’єктом.');
    requireValue(profiles.includes(options.profile), 'Оберіть режим start або maps.');
    requireValue(own(data.themes, options.theme), `Невідома палітра ${options.theme}.`);
    requireValue(own(data.builds, options.build), `Невідомий білд ${options.build}.`);
    requireValue(isInteger(options.mapTier, 1, 15), 'Оберіть робочий тир від 1 до 15.');
    requireValue(typeof options.audio === 'boolean', 'Налаштування audio має бути true або false.');
  }

  function validateData(data) {
    requireValue(isObject(data), 'Очікується об’єкт конфігурації.');
    for (const key of ['themes', 'builds', 'scenarios']) {
      requireValue(isObject(data[key]) && Object.keys(data[key]).length > 0, `Конфігурація потребує непорожній розділ ${key}.`);
    }
    requireValue(Array.isArray(data.rules) && data.rules.length > 0, 'Конфігурація потребує впорядкований масив rules.');
    const ids = new Set();
    const styleIds = new Set();
    for (const [index, rule] of data.rules.entries()) {
      requireValue(isObject(rule) && isFilterText(rule.id) && isLabel(rule.label), `Правило ${index + 1} потребує id і label.`);
      requireValue(!ids.has(rule.id), `Правило ${rule.id} повторюється.`);
      ids.add(rule.id);
      requireValue(['Show', 'Hide'].includes(rule.action), `${rule.id}: action має бути Show або Hide.`);
      requireValue(Array.isArray(rule.conditions), `${rule.id}: conditions має бути масивом.`);
      if (rule.profiles !== undefined) {
        requireValue(Array.isArray(rule.profiles) && rule.profiles.length > 0 && rule.profiles.every((entry) => profiles.includes(entry)),
          `${rule.id}: невідомий режим фільтра.`);
      }
      if (rule.builds !== undefined) {
        requireValue(Array.isArray(rule.builds) && rule.builds.length > 0 && rule.builds.every((id) => typeof id === 'string' && own(data.builds, id)),
          `${rule.id}: невідомий профіль білда.`);
      }
      if (rule.style !== undefined) {
        requireValue(rule.action === 'Show' && isFilterText(rule.style), `${rule.id}: стиль можна вказати для правила Show.`);
        styleIds.add(rule.style);
      }
      rule.conditions.forEach((condition) => validateCondition(condition, rule.id));

      if (index === data.rules.length - 1) {
        requireValue(rule.action === 'Show' && rule.conditions.length === 0 && rule.profiles === undefined && rule.builds === undefined,
          'Останнє правило має бути безумовним Show, щоб зберегти невідомі дропи.');
      } else {
        requireValue(rule.conditions.length > 0, `${rule.id}: безумовне правило дозволене лише наприкінці.`);
      }
    }

    for (const [id, theme] of Object.entries(data.themes)) {
      requireValue(isFilterText(id) && isObject(theme) && isLabel(theme.label) && isObject(theme.styles), `Палітра ${id} потребує label і styles.`);
      for (const name of styleIds) requireValue(own(theme.styles, name), `У палітрі ${id} бракує стилю ${name}.`);
      for (const [name, style] of Object.entries(theme.styles)) validateStyle(style, `${id}.${name}`);
    }
    for (const [id, build] of Object.entries(data.builds)) {
      requireValue(isFilterText(id) && isObject(build) && isLabel(build.label), `Білд ${id} потребує label.`);
      for (const name of buildReferences) {
        requireValue(Array.isArray(build[name]) && build[name].every(isFilterText), `${id}.${name} має бути списком назв.`);
      }
    }
    for (const [id, scenario] of Object.entries(data.scenarios)) {
      requireValue(isObject(scenario) && isLabel(scenario.label) && isInteger(scenario.areaLevel, 1, 100) && Array.isArray(scenario.items),
        `Сцена ${id} потребує label, areaLevel і items.`);
      requireValue(scenario.compareFootprints === undefined || typeof scenario.compareFootprints === 'boolean',
        `Сцена ${id}: compareFootprints має бути true або false.`);
      requireValue(scenario.items.every((item) => isObject(item) && isLabel(item.name) && isLabel(item.Class) && isLabel(item.BaseType)),
        `У кожному прикладі сцени ${id} потрібні name, Class і BaseType.`);
      for (const [field, max] of [['Width', 6], ['Height', 5]]) {
        requireValue(scenario.items.every((item) => item[field] === undefined || isInteger(item[field], 1, max)),
          `Сцена ${id}: ${field} має бути цілим числом від 1 до ${max}.`);
      }
    }
    if (data.currencyFamilies !== undefined) {
      requireValue(isObject(data.currencyFamilies), 'currencyFamilies має бути об’єктом родин валют.');
      for (const [id, family] of Object.entries(data.currencyFamilies)) {
        requireValue(isObject(family) && isLabel(family.label) && Array.isArray(family.tiers) && family.tiers.length === 3,
          `Родина валюти ${id} потребує назви й трьох варіантів.`);
        requireValue(family.tiers.every((tier) => isObject(tier) && isLabel(tier.label) && isFilterText(tier.name)),
          `У кожному варіанті родини ${id} потрібні label і точна назва name.`);
        requireValue(new Set(family.tiers.map((tier) => tier.name)).size === 3, `У родині ${id} повторюється назва валюти.`);
      }
    }
    validateOptions(data, data.defaults);
    return true;
  }

  function resolve(value, options, build) {
    if (!isObject(value)) return value;
    if (value.ref === 'mapTier') return Math.max(0, options.mapTier + (value.offset ?? 0));
    return build[value.ref.slice('build.'.length)];
  }

  function rgba(hex) {
    const withAlpha = hex.length === 7 ? `${hex}FF` : hex;
    return withAlpha.slice(1).match(/../g).map((pair) => parseInt(pair, 16)).join(' ');
  }

  function emitCondition([field, op, value]) {
    if (booleanFields.includes(field)) return `${field} ${value ? 'True' : 'False'}`;
    if (textFields.includes(field)) {
      const names = Array.isArray(value) ? value : [value];
      return `${field} ${op} ${names.map((name) => `"${name}"`).join(' ')}`;
    }
    return `${field} ${op} ${value}`;
  }

  function emitStyle(style) {
    if (!style) return [];
    const lines = [
      `SetFontSize ${style.fontSize}`,
      `SetTextColor ${rgba(style.text)}`,
      `SetBackgroundColor ${rgba(style.background)}`,
      `SetBorderColor ${rgba(style.border)}`,
    ];
    if (style.sound) lines.push(`PlayAlertSound ${style.sound.id} ${style.sound.volume}`);
    if (style.icon) lines.push(`MinimapIcon ${style.icon.size} ${style.icon.color} ${style.icon.shape}`);
    if (style.beam) lines.push(`PlayEffect ${style.beam.color}${style.beam.temporary ? ' Temp' : ''}`);
    return lines;
  }

  function compile(data, overrides = {}) {
    validateData(data);
    requireValue(isObject(overrides), 'Параметри генератора мають бути об’єктом.');
    const options = { ...data.defaults, ...overrides };
    validateOptions(data, options);
    const build = data.builds[options.build];
    const theme = data.themes[options.theme];
    const rules = [];

    for (const rule of data.rules) {
      if (rule.profiles && !rule.profiles.includes(options.profile)) continue;
      if (rule.builds && !rule.builds.includes(options.build)) continue;
      const conditions = rule.conditions.map(([field, op, value]) => [field, op, resolve(value, options, build)]);
      if (conditions.some(([, , value]) => Array.isArray(value) && value.length === 0)) continue;
      const style = rule.style ? { ...theme.styles[rule.style] } : null;
      if (style && !options.audio) delete style.sound;
      rules.push({ ...rule, conditions, resolvedStyle: style });
    }

    const waystonePolicy = options.profile === 'maps' ? `Waystone tier: ${options.mapTier}` : 'Waystones: area-based progression';
    const header = [
      '# PoE 2 Companion | Conquerors of Wraeclast | Review build',
      `# Profile: ${options.profile} | Theme: ${options.theme} | Build: ${options.build} | ${waystonePolicy}`,
      '# Generated from config/. The game uses the first matching rule.',
    ].join('\n');
    const blocks = rules.map((rule) => {
      const label = rule.label.replace(/[\r\n]+/g, ' ').trim();
      const body = [...rule.conditions.map(emitCondition), ...emitStyle(rule.resolvedStyle)];
      return [`# ${rule.id} | ${label}`, rule.action, ...body.map((line) => `    ${line}`)].join('\n');
    });

    return { options, rules, text: `${header}\n\n${blocks.join('\n\n')}\n` };
  }

  function matches([field, op, value], item) {
    if (textFields.includes(field)) {
      if (typeof item[field] !== 'string') return false;
      const actual = item[field].toLowerCase();
      const names = Array.isArray(value) ? value : [value];
      const same = names.some((name) => op === '=' ? actual.includes(name.toLowerCase()) : actual === name.toLowerCase());
      return op === '!=' ? !same : same;
    }
    if (field === 'Rarity') {
      const actual = item.Rarity ?? 'Normal';
      return own(rank, actual) && compare[op](rank[actual], rank[value]);
    }
    if (booleanFields.includes(field)) return (item[field] ?? false) === value;

    const defaults = { StackSize: 1, Sockets: 0, Quality: 0, UnidentifiedItemTier: 0 };
    const actual = item[field] ?? defaults[field];
    return Number.isFinite(actual) && compare[op](actual, value);
  }

  function evaluate(rules, item) {
    const rule = rules.find((entry) => entry.conditions.every((condition) => matches(condition, item)));
    return { rule: rule ?? null, style: rule?.resolvedStyle ?? null, visible: rule ? rule.action === 'Show' : true };
  }

  return { compile, evaluate, validateData };
});
