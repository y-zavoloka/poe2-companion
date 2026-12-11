const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readConfig } = require('../config/load.cjs');
const { compile, evaluate, validateData } = require('../src/engine.js');

const data = readConfig();

function drop(BaseType, Class, properties = {}) {
  return { name: BaseType, BaseType, Class, AreaLevel: 79, ItemLevel: 79, ...properties };
}

function currency(name, properties) {
  return drop(name, 'Stackable Currency', properties);
}

function basedOn(scenarioId, name) {
  const scenario = data.scenarios[scenarioId];
  const item = scenario.items.find((entry) => entry.name === name);
  assert.ok(item, `${scenarioId}: ${name}`);
  return { AreaLevel: scenario.areaLevel, ...item };
}

test('all packaged themes and builds compile in both profiles and at the target endpoints', () => {
  assert.equal(validateData(data), true);
  for (const theme of Object.keys(data.themes)) {
    for (const build of Object.keys(data.builds)) {
      for (const profile of ['start', 'maps']) {
        for (const mapTier of [1, 15]) {
          const compiled = compile(data, { theme, build, profile, mapTier });
          assert.ok(compiled.rules.length > 20);
          assert.match(compiled.text, /^# PoE 2 Companion/);
          assert.doesNotMatch(compiled.text, /\[object Object\]|undefined|#NaN/);
          assert.deepEqual(compiled.rules.at(-1).conditions, []);
          assert.equal(compiled.rules.at(-1).action, 'Show');
          assert.equal(evaluate(compiled.rules, drop('Future League Item', 'Future Class')).visible, true);
        }
      }
    }
  }
});

test('currency priority distinguishes valuable, known cheap, and unknown drops', () => {
  const { rules } = compile(data, { profile: 'maps' });
  assert.equal(evaluate(rules, currency('Mirror of Kalandra')).rule.style, 'jackpot');
  assert.equal(evaluate(rules, currency("Hinekora's Lock")).rule.style, 'jackpot');
  assert.equal(evaluate(rules, currency('Divine Orb')).rule.style, 'valuable');
  assert.equal(evaluate(rules, currency("Perfect Jeweller's Orb")).rule.style, 'valuable');
  assert.notEqual(evaluate(rules, currency('Orb of Transmutation')).rule.style, 'unknown');
  const unknown = evaluate(rules, currency('Future Currency for Regression Testing'));
  assert.equal(unknown.visible, true);
  assert.equal(unknown.rule.style, 'unknown');
  assert.equal(unknown.style.sound, undefined);
});

test('currency review shows six real families with individually classified ranks', () => {
  assert.equal(Object.keys(data.currencyFamilies).length, 6);
  const start = compile(data, { profile: 'start' });
  const maps = compile(data, { profile: 'maps' });
  const names = new Set();

  for (const family of Object.values(data.currencyFamilies)) {
    assert.equal(family.tiers.length, 3);
    const startStyles = new Set();
    for (const tier of family.tiers) {
      assert.ok(!names.has(tier.name), tier.name);
      names.add(tier.name);
      const startResult = evaluate(start.rules, currency(tier.name));
      const mapsResult = evaluate(maps.rules, currency(tier.name));
      assert.equal(startResult.visible, true, tier.name);
      assert.notEqual(startResult.rule.style, 'unknown', tier.name);
      assert.notEqual(mapsResult.rule.style, 'unknown', tier.name);
      startStyles.add(startResult.rule.style);
    }
    assert.equal(startStyles.size, 3, family.label);
  }
  assert.equal(names.size, 18);
  assert.notEqual(evaluate(start.rules, currency('Perfect Orb of Transmutation')).rule.style, 'valuable');
  assert.equal(evaluate(start.rules, currency('Perfect Exalted Orb')).rule.style, 'valuable');
});

test('same-base Tier 5 rare is visibly above Tier 3 and works in both profiles', () => {
  const scene = data.scenarios.highlights;
  assert.equal(Object.keys(data.scenarios)[0], 'highlights');
  assert.equal(scene.items[0].BaseType, 'Mirror of Kalandra');
  const examples = scene.items.filter((item) => item.UnidentifiedItemTier);
  assert.equal(examples.length, 2);
  assert.equal(examples[0].BaseType, examples[1].BaseType);
  for (const profile of ['start', 'maps']) {
    for (const build of ['generic', 'chaos-lich']) {
      const { rules, text } = compile(data, { profile, build });
      const lowTier = evaluate(rules, { AreaLevel: scene.areaLevel, ...examples[0] });
      const highTier = evaluate(rules, { AreaLevel: scene.areaLevel, ...examples[1] });
      assert.equal(lowTier.visible && highTier.visible, true);
      assert.notEqual(lowTier.rule.style, highTier.rule.style);
      assert.ok(highTier.style.fontSize > lowTier.style.fontSize);
      assert.match(text, /UnidentifiedItemTier >= 5/);
      assert.notEqual(evaluate(rules, { ...examples[1], AreaLevel: scene.areaLevel, Identified: true }).rule.style, highTier.rule.style);
    }
  }
});

test('each palette preserves the size hierarchy and fade from utility to jackpot', () => {
  const opacity = (hex) => hex.length === 9 ? Number.parseInt(hex.slice(7), 16) : 255;
  for (const theme of Object.values(data.themes)) {
    const s = theme.styles;
    assert.ok(s.utility.fontSize <= 23);
    assert.ok(s.jackpot.fontSize >= 44);
    const sizes = ['utility', 'tradeMedium', 'trade', 'tradeCompact', 'tradeTierFour', 'tradePrime', 'ownPrime', 'jackpot'];
    for (let index = 1; index < sizes.length; index += 1) {
      assert.ok(s[sizes[index]].fontSize > s[sizes[index - 1]].fontSize, `${theme.label}: ${sizes[index]}`);
    }
    assert.ok(opacity(s.utility.background) < opacity(s.trade.background));
    assert.ok(opacity(s.trade.background) < opacity(s.tradePrime.background));
    assert.ok(s.tradeCompact.fontSize - s.tradeMedium.fontSize >= 8);
    assert.ok(opacity(s.tradeMedium.background) < opacity(s.tradeCompact.background));
    assert.equal(opacity(s.tradeCompact.border), 255);
    assert.equal(opacity(s.tradeMedium.border), 0);
    assert.equal(opacity(s.jackpot.background), 255);
    assert.equal(opacity(s.utility.border), 0);
  }
});

test('translucent labels preserve text contrast against dark and bright scenes', () => {
  const channels = (hex) => hex.slice(1).match(/../g).map((part) => Number.parseInt(part, 16));
  const composite = ([r, g, b, alpha = 255], background) =>
    [r, g, b].map((channel, index) => (channel * alpha + background[index] * (255 - alpha)) / 255);
  const luminance = (rgb) => rgb.map((channel) => channel / 255)
    .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
    .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);

  for (const theme of Object.values(data.themes)) {
    for (const [id, style] of Object.entries(theme.styles)) {
      for (const ground of [[0, 0, 0], [255, 255, 255]]) {
        const background = composite(channels(style.background), ground);
        const text = composite(channels(style.text), background);
        const [dark, light] = [luminance(text), luminance(background)].sort((a, b) => a - b);
        assert.ok((light + 0.05) / (dark + 0.05) >= 4.5, `${theme.label} · ${id} · ground ${ground.join(',')}`);
      }
    }
  }
});

test('special drops outrank gear disposal and map filters', () => {
  const { rules } = compile(data, { profile: 'maps', mapTier: 15, build: 'lightning-arrow' });
  assert.equal(evaluate(rules, basedOn('t15-maps', 'Uncut Skill Gem (Level 20)')).rule.style, 'gemRare');
  assert.notEqual(evaluate(rules, basedOn('t15-maps', 'Uncut Support Gem (Level 5)')).rule.style, 'gemRare');
  assert.equal(evaluate(rules, basedOn('act1', 'Smithing Tools')).visible, true);
  assert.equal(evaluate(rules, drop('Crude Bow', 'Bows', { Rarity: 'Unique' })).visible, true);
});

test('first Atlas shows low waystones while maps preserves the working tier and reserve', () => {
  const start = compile(data, { profile: 'start' });
  const maps = compile(data, { profile: 'maps', mapTier: 15 });
  const firstMap = basedOn('early-atlas', 'Waystone (Tier 1)');
  assert.equal(evaluate(start.rules, firstMap).rule.style, 'map');
  assert.equal(evaluate(start.rules, basedOn('early-atlas', 'Waystone (Tier 3)')).rule.style, 'mapHigh');
  assert.equal(evaluate(compile(data, { mapTier: 1 }).rules, firstMap).rule.style, 'map');
  assert.equal(evaluate(maps.rules, basedOn('t15-maps', 'Waystone (Tier 14)')).rule.style, 'mapReserve');
  assert.equal(evaluate(maps.rules, basedOn('t15-maps', 'Waystone (Tier 15)')).rule.style, 'map');
  assert.equal(evaluate(maps.rules, basedOn('t15-maps', 'Waystone (Tier 16)')).rule.style, 'mapHigh');
  assert.equal(evaluate(maps.rules, basedOn('t15-maps', 'Waystone (Tier 12)')).visible, false);
  const lowerTarget = compile(data, { profile: 'maps', mapTier: 12 });
  assert.equal(evaluate(lowerTarget.rules, basedOn('t15-maps', 'Waystone (Tier 12)')).visible, true);
});

test('build candidates outrank disposal while compact rare utility tapers after the campaign', () => {
  const generic = compile(data);
  const archer = compile(data, { build: 'lightning-arrow' });
  const bow = drop('Dualstring Bow', 'Bows', { Rarity: 'Rare', Width: 2, Height: 4, AreaLevel: 40, ItemLevel: 42 });
  assert.equal(evaluate(archer.rules, bow).rule.style, 'own');
  assert.equal(evaluate(generic.rules, bow).rule.style, 'quiet');

  const ring = drop('Iron Ring', 'Rings', { Rarity: 'Rare', Width: 1, Height: 1, AreaLevel: 56, ItemLevel: 58 });
  assert.equal(evaluate(archer.rules, ring).rule.style, 'utility');
  const largeArmor = drop('Rusted Cuirass', 'Body Armours', { Rarity: 'Rare', Width: 2, Height: 3, AreaLevel: 56, ItemLevel: 54 });
  assert.equal(evaluate(generic.rules, largeArmor).rule.style, 'quiet');
  assert.equal(evaluate(archer.rules, { ...largeArmor, AreaLevel: 80, ItemLevel: 80 }).visible, false);
  assert.notEqual(evaluate(archer.rules, { ...ring, AreaLevel: 80, ItemLevel: 80 }).rule.style, 'utility');
});

test('ordinary endgame trade rares are picked by tab cells while stronger signals keep large gear', () => {
  const properties = { Rarity: 'Rare', UnidentifiedItemTier: 3 };
  const armour = drop('Vaal Cuirass', 'Body Armours', { ...properties, Width: 2, Height: 3 });
  const select = (rules, item, changes = {}) => evaluate(rules, { ...item, ...changes });
  const stylesByCells = { 1: 'tradeCompact', 2: 'trade', 3: 'tradeMedium', 4: 'tradeMedium' };

  for (const profile of ['start', 'maps']) {
    const { rules, text } = compile(data, { profile });
    assert.match(text, /AreaLevel >= 72\n    Width == 2\n    Height == 1\n    Rarity == Rare/);
    assert.equal(select(rules, armour, { AreaLevel: 71 }).rule.style, 'trade');
    assert.equal(select(rules, armour, { AreaLevel: 72 }).visible, false);
    for (let width = 1; width <= 6; width += 1) {
      for (let height = 1; height <= 5; height += 1) {
        const result = select(rules, armour, { Width: width, Height: height });
        const cells = width * height;
        assert.equal(result.visible, cells <= 4, `${profile}, ${width} × ${height}`);
        if (result.visible) assert.equal(result.rule.style, stylesByCells[cells]);
      }
    }
    assert.equal(select(rules, armour, { UnidentifiedItemTier: 4 }).rule.style, 'tradeTierFour');
    assert.equal(select(rules, armour, { UnidentifiedItemTier: 5 }).rule.style, 'tradePrime');
    assert.equal(select(rules, armour, { BaseType: 'Death Mail' }).rule.id, 'trade-endgame-bases');
    assert.equal(select(rules, armour, { Rarity: 'Unique' }).visible, true);
    assert.equal(evaluate(rules, basedOn('trade-stash', 'Sapphire Ring')).rule.style, 'tradeCompact');

    const buildRules = compile(data, { profile, build: 'lightning-arrow' }).rules;
    const bow = basedOn('trade-stash', 'Composite Bow');
    assert.equal(evaluate(rules, bow).visible, false);
    assert.equal(evaluate(buildRules, bow).rule.style, 'own');
    const focus = drop('Woven Focus', 'Foci', { ...properties, Width: 2, Height: 3 });
    const lichRules = compile(data, { profile, build: 'chaos-lich' }).rules;
    assert.equal(evaluate(rules, focus).visible, false);
    assert.equal(evaluate(lichRules, focus).rule.id, 'own-rare-gear-map');
  }
});

test('1.0 weapons follow the gear rules through campaign and strict maps', () => {
  const { rules: campaign } = compile(data, { profile: 'start' });
  const { rules: maps } = compile(data, { profile: 'maps' });
  for (const [name, itemClass] of [
    ['Glass Shank', 'Daggers'],
    ['Clay Trap', 'Traps'],
    ['Shortsword', 'One Hand Swords'],
    ['Corroded Longsword', 'Two Hand Swords'],
  ]) {
    const item = drop(name, itemClass);
    assert.equal(evaluate(campaign, { ...item, AreaLevel: 5, ItemLevel: 5 }).rule.id, 'gear-opening');
    assert.equal(evaluate(maps, item).visible, false);
    assert.equal(evaluate(maps, { ...item, Rarity: 'Unique' }).visible, true);
  }
  const gloves = drop('Stocky Mitts', 'Gloves', { Rarity: 'Rare', Width: 2, Height: 2, AreaLevel: 56, ItemLevel: 56 });
  assert.equal(evaluate(campaign, gloves).rule.id, 'gear-generic-rare-late-campaign');
});

test('strict maps keep eligible exceptional and chancing bases before ordinary gear is hidden', () => {
  const { rules, text } = compile(data, { profile: 'maps' });
  const body = drop('Vaal Cuirass', 'Body Armours');
  assert.equal(evaluate(rules, { ...body, Quality: 25 }).rule.id, 'craft-exceptional-quality');
  assert.equal(evaluate(rules, { ...body, Sockets: 3 }).rule.id, 'craft-exceptional-three-sockets');
  assert.equal(evaluate(rules, { ...body, Sockets: 2 }).visible, false);
  assert.equal(evaluate(rules, { ...body, Quality: 25, Corrupted: true }).visible, false);
  const focus = drop('Woven Focus', 'Foci', { Sockets: 2 });
  assert.equal(evaluate(rules, focus).rule.id, 'craft-exceptional-two-sockets');
  assert.equal(evaluate(rules, { ...focus, Mirrored: true }).visible, false);
  for (const belt of ['Heavy Belt', 'Utility Belt']) {
    const base = drop(belt, 'Belts');
    assert.equal(evaluate(rules, base).rule.id, 'trade-chancing-belts');
    assert.equal(evaluate(rules, { ...base, Corrupted: true }).visible, false);
    assert.equal(evaluate(rules, { ...base, ItemLevel: 83, Mirrored: true }).visible, false);
  }
  assert.match(text, /Mirrored False/);
});

test('sound switch applies to the preview and emits a silent filter without modifying the theme', () => {
  const audible = compile(data);
  const silent = compile(data, { audio: false });
  const mirror = currency('Mirror of Kalandra');
  assert.equal(evaluate(audible.rules, mirror).style.sound.id, 6);
  assert.equal(evaluate(silent.rules, mirror).style.sound, undefined);
  assert.match(audible.text, /\bPlayAlertSound 6 \d+\b/);
  assert.doesNotMatch(silent.text, /\bPlayAlertSound\b/);
  assert.equal(evaluate(compile(data).rules, mirror).style.sound.id, 6);
});

test('invalid input and a missing catch-all stop generation', () => {
  assert.throws(() => compile(data, { mapTier: 0 }), /тир/);
  assert.throws(() => compile(data, { theme: 'missing' }), /палітра/);
  const truncated = { ...data, rules: data.rules.slice(0, -1) };
  assert.throws(() => validateData(truncated), /Останнє правило/);
  const edited = structuredClone(data);
  edited.rules[0].conditions.push(['BaseType', '==', 'quote"\nHide']);
  assert.throws(() => compile(edited), /назв/);
  const badDimensions = structuredClone(data);
  badDimensions.scenarios['trade-stash'].items[0].Width = '1';
  assert.throws(() => validateData(badDimensions), /Width має бути цілим/);
});
