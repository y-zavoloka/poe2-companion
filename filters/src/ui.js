(function () {
  'use strict';

  const engine = window.FilterEngine;
  const initialData = window.FILTER_DATA;
  const byId = (id) => document.getElementById(id);
  const controls = {
    profile: byId('profile'),
    build: byId('build'),
    theme: byId('theme'),
    mapTier: byId('map-tier'),
    audio: byId('audio'),
  };
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  const scenarioSelect = byId('scenario');
  const showHidden = byId('show-hidden');
  const areaInput = byId('area-level');
  const currencyAreaInput = byId('currency-area-level');
  const board = byId('loot-board');
  const inspector = byId('inspector-body');
  const editor = byId('config-editor');
  const outputDialog = byId('output-dialog');
  const customDialog = byId('custom-dialog');
  const customForm = byId('custom-form');
  const filterCode = byId('filter-code');
  const colors = {
    Brown: '#a67f69', Red: '#f38ba8', Green: '#a6e3a1', Blue: '#89b4fa',
    White: '#f5e0dc', Yellow: '#f9e2af', Cyan: '#94e2d5', Grey: '#a6adc8',
    Orange: '#fab387', Pink: '#f5c2e7', Purple: '#cba6f7',
  };
  const propertyNames = {
    Class: 'Клас', BaseType: 'База', Rarity: 'Рідкість', AreaLevel: 'Рівень зони',
    ItemLevel: 'Рівень предмета', GemLevel: 'Рівень ґема', WaystoneTier: 'Тир Waystone',
    StackSize: 'Розмір стака', UnidentifiedItemTier: 'Тир невпізнаного предмета',
    Sockets: 'Гнізда', Quality: 'Якість', Identified: 'Ідентифіковано', Corrupted: 'Corrupted', Mirrored: 'Mirrored',
  };
  let data;
  let compiled;
  let entries = [];
  let customItems = [];
  let selectedKey = null;
  let editorSnapshot;
  let customBaseExample;
  let soundPlayer;

  function node(tag, className, content) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (content !== undefined) element.textContent = content;
    return element;
  }

  function tell(message, statusId = 'status', isError = false) {
    const status = byId(statusId);
    status.textContent = message;
    status.hidden = !message;
    status.classList.toggle('error', isError);
  }

  function showTab(selected) {
    for (const tab of tabs) {
      const active = tab === selected;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      byId(tab.getAttribute('aria-controls')).hidden = !active;
    }
    if (selected.id === 'config-tab' && editorSnapshot === undefined) updateConfigText();
    if (selected.id === 'currency-tab') renderCurrencyFamilies();
    if (selected.id === 'rules-tab') renderRuleTable();
  }

  function setOptions(select, options, selected) {
    select.replaceChildren(...Object.entries(options).map(([value, option]) => {
      const item = node('option', '', option.label);
      item.value = value;
      return item;
    }));
    if (selected !== undefined) select.value = selected;
  }

  function syncSettings() {
    for (const [key, control] of Object.entries(controls)) {
      if (key === 'audio') control.checked = compiled.options.audio;
      else control.value = compiled.options[key];
    }
    const automaticTiering = compiled.options.profile === 'start';
    controls.mapTier.disabled = automaticTiering;
    const tierField = controls.mapTier.closest('label');
    tierField.title = automaticTiering ? 'На старті видимість Waystones змінюється за рівнем зони.' : 'Потрібний тир для стабільного фарму.';
    byId('map-tier-label').textContent = automaticTiering ? 'Тир мап · автоматично' : 'Робочий тир мап';
    if (automaticTiering) {
      controls.mapTier.value = '';
      controls.mapTier.placeholder = 'За рівнем зони';
    }
    const description = data.builds[compiled.options.build].description;
    const caption = byId('build-description');
    caption.textContent = description || '';
    caption.hidden = !description;
  }

  function updateSettings() {
    try {
      const mapTier = controls.mapTier.valueAsNumber;
      const options = {
        profile: controls.profile.value,
        build: controls.build.value,
        theme: controls.theme.value,
        mapTier: Number.isInteger(mapTier) ? Math.min(15, Math.max(1, mapTier)) : compiled.options.mapTier,
        audio: controls.audio.checked,
      };
      compiled = engine.compile(data, options);
      if (editor.value === editorSnapshot) updateConfigText();
      tell('');
      syncSettings();
      refreshScene();
      renderSpotlight();
      if (!byId('rules-panel').hidden) renderRuleTable();
    } catch (error) {
      syncSettings();
      tell(error.message, 'status', true);
    }
  }

  function adoptConfig(nextData) {
    engine.validateData(nextData);
    const nextCompiled = engine.compile(nextData, nextData.defaults);
    const lastScenario = scenarioSelect.value || new URLSearchParams(window.location.search).get('scene');
    data = nextData;
    compiled = nextCompiled;
    setOptions(controls.build, data.builds, compiled.options.build);
    setOptions(controls.theme, data.themes, compiled.options.theme);
    setOptions(scenarioSelect, data.scenarios, Object.hasOwn(data.scenarios, lastScenario) ? lastScenario : undefined);
    const examples = Object.values(data.scenarios).flatMap((scenario) => scenario.items);
    fillDatalist('custom-bases', examples.map((item) => item.BaseType));
    fillDatalist('custom-classes', examples.map((item) => item.Class));
    syncSettings();
    configureScenario();
    renderSpotlight();
    if (!byId('rules-panel').hidden) renderRuleTable();
  }

  function fillDatalist(id, values) {
    const unique = [...new Set(values.filter(Boolean))].sort();
    byId(id).replaceChildren(...unique.map((value) => {
      const option = node('option');
      option.value = value;
      return option;
    }));
  }

  function configureScenario() {
    const scenario = data.scenarios[scenarioSelect.value];
    areaInput.value = scenario.areaLevel;
    if (scenario.compareFootprints) showHidden.checked = true;
    selectedKey = null;
    refreshScene();
  }

  function evaluateDrop(sample, areaLevel) {
    const item = { ...sample, AreaLevel: areaLevel, ItemLevel: sample.ItemLevel ?? areaLevel };
    return { item, result: engine.evaluate(compiled.rules, item) };
  }

  function refreshScene() {
    const scenario = data.scenarios[scenarioSelect.value];
    const enteredArea = areaInput.valueAsNumber;
    const areaLevel = Number.isInteger(enteredArea) ? Math.min(100, Math.max(1, enteredArea)) : scenario.areaLevel;
    areaInput.value = areaLevel;
    currencyAreaInput.value = areaLevel;
    const prepareEntry = (key, sample, custom = false) => ({ key, custom, ...evaluateDrop(sample, areaLevel) });
    entries = [
      ...scenario.items.map((item, index) => prepareEntry(`scene-${index}`, item)),
      ...customItems.map(({ key, item }) => prepareEntry(key, item, true)),
    ];
    if (!entries.some((entry) => entry.key === selectedKey)) {
      selectedKey = (entries.find((entry) => entry.result.visible) || entries[0])?.key || null;
    }
    renderBoard();
    renderInspector();
    if (!byId('currency-panel').hidden) renderCurrencyFamilies();
  }

  function itemName(item) {
    return item.name || item.BaseType || 'Предмет';
  }

  function itemMeta(item) {
    const details = [];
    if (item.GemLevel > 0) details.push(`ґем ${item.GemLevel}`);
    if (item.WaystoneTier > 0) details.push(`T${item.WaystoneTier}`);
    if (item.StackSize > 1) details.push(`×${item.StackSize}`);
    return details.join(' · ');
  }

  function footprintText({ Width, Height }) {
    if (!Number.isInteger(Width) || Width < 1 || !Number.isInteger(Height) || Height < 1) return '';
    return `${Width} × ${Height} · ${Width * Height} кл.`;
  }

  function unidentifiedTier(item) {
    return !item.Identified && item.UnidentifiedItemTier > 0 ? item.UnidentifiedItemTier : null;
  }

  function paintLabel(label, style) {
    if (!style) return;
    label.style.setProperty('--item-fg', style.text);
    label.style.setProperty('--item-bg', style.background);
    label.style.setProperty('--item-border', style.border);
    label.style.setProperty('--item-game-font', String(style.fontSize));
  }

  function formatItemLabel(entry) {
    const { item, result } = entry;
    const label = node('span', 'loot-label');
    label.append(node('span', 'loot-label-text', itemName(item)));
    paintLabel(label, result.style);
    return label;
  }

  function renderSpotlight() {
    const drops = [];
    const seen = new Set();
    for (const [sceneId, scenario] of Object.entries(data.scenarios)) {
      for (const [index, sample] of scenario.items.entries()) {
        if (drops.length === 4) break;
        if (sample.Class !== 'Stackable Currency' || seen.has(sample.BaseType)) continue;
        const entry = evaluateDrop(sample, scenario.areaLevel);
        if (!entry.result.visible || !['jackpot', 'valuable'].includes(entry.result.rule?.style)) continue;
        seen.add(sample.BaseType);
        const button = node('button', 'spotlight-item');
        button.type = 'button';
        button.append(formatItemLabel(entry));
        button.addEventListener('click', () => {
          scenarioSelect.value = sceneId;
          areaInput.value = scenario.areaLevel;
          selectedKey = `scene-${index}`;
          byId('preview-search').value = '';
          showTab(byId('preview-tab'));
          refreshScene();
          byId('inspector').scrollIntoView({ block: 'nearest' });
        });
        drops.push(button);
      }
      if (drops.length === 4) break;
    }
    byId('spotlight-drops').replaceChildren(...drops);
    byId('currency-spotlight').hidden = drops.length === 0;
  }

  function renderCurrencyFamilies() {
    const families = Object.values(data.currencyFamilies ?? initialData.currencyFamilies ?? {});
    const area = Number(areaInput.value);
    const rows = families.map((family) => {
      const section = node('section', 'currency-family');
      const title = node('h3', 'currency-family-title', family.label);
      const tiers = node('ul', 'currency-tiers');
      for (const tier of family.tiers) {
        const entry = evaluateDrop({ name: tier.name, BaseType: tier.name, Class: 'Stackable Currency', Rarity: 'Normal' }, area);
        const { result } = entry;
        const cell = node('li', `currency-tier${result.visible ? '' : ' is-hidden'}`);
        cell.append(node('span', 'currency-rank', tier.label), formatItemLabel(entry));
        const ruleName = result.rule?.label;
        const status = result.visible ? ruleName : ['Сховано', ruleName].filter(Boolean).join(' · ');
        if (status) cell.append(node('span', 'currency-tier-status', status));
        tiers.append(cell);
      }
      section.append(title, tiers);
      return section;
    });
    const fallback = node('p', 'empty-state', 'У конфігурації немає родин орбів.');
    byId('currency-families').replaceChildren(...(rows.length ? rows : [fallback]));
  }

  function isItemMatch(entry, query) {
    const { item, result } = entry;
    const tier = unidentifiedTier(item);
    return [itemName(item), item.BaseType, item.Class, item.Rarity, itemMeta(item), tier && `Tier ${tier}`, result.rule?.id, result.rule?.label]
      .some((value) => value && String(value).toLocaleLowerCase().includes(query));
  }

  function renderBoard() {
    const query = byId('preview-search').value.trim().toLocaleLowerCase();
    const { compareFootprints } = data.scenarios[scenarioSelect.value];
    const visible = entries.filter((entry) => entry.result.visible).length;
    const filtered = entries.filter((entry) => (showHidden.checked || entry.result.visible) && isItemMatch(entry, query));
    const stats = [`Показано фільтром: ${visible}`, `Сховано: ${entries.length - visible}`];
    if (query) stats.push(`За пошуком: ${filtered.length}`);
    byId('preview-stats').textContent = stats.join(' · ');

    const labels = filtered.map((entry) => {
      const { item, key, result } = entry;
      const button = node('button', `loot-item${result.visible ? '' : ' is-hidden'}`);
      button.type = 'button';
      button.dataset.key = key;
      button.setAttribute('aria-pressed', String(key === selectedKey));
      const label = formatItemLabel(entry);
      if (result.visible && result.style?.beam) {
        button.classList.add('has-beam');
        button.style.setProperty('--beam-color', colors[result.style.beam.color] || colors.White);
      }
      if (result.visible && result.style?.icon) {
        const icon = node('span', 'loot-icon');
        icon.style.setProperty('--icon-color', colors[result.style.icon.color] || colors.White);
        icon.dataset.shape = result.style.icon.shape.toLocaleLowerCase();
        icon.setAttribute('aria-hidden', 'true');
        label.prepend(icon);
      }
      button.append(label);
      const footprint = compareFootprints ? footprintText(item) : '';
      if (footprint) {
        const details = node('span', 'loot-footprint', footprint);
        const grid = node('span', 'loot-footprint-grid');
        grid.setAttribute('aria-hidden', 'true');
        grid.style.setProperty('--footprint-width', String(item.Width));
        grid.style.setProperty('--footprint-height', String(item.Height));
        details.prepend(grid);
        button.append(details);
      }
      const meta = [itemMeta(item), !result.visible ? 'Сховано' : '', entry.custom ? 'Свій тест' : ''].filter(Boolean);
      if (meta.length) button.append(node('span', 'loot-meta', meta.join(' · ')));
      const tier = unidentifiedTier(item);
      if (tier) {
        const marker = node('span', 'loot-tier', `Tier ${tier}`);
        marker.classList.toggle('loot-tier-high', tier >= 5);
        marker.title = 'Тир невпізнаного предмета';
        button.append(marker);
      }
      button.addEventListener('click', () => {
        selectedKey = key;
        for (const itemButton of board.querySelectorAll('.loot-item')) {
          itemButton.setAttribute('aria-pressed', String(itemButton.dataset.key === key));
        }
        renderInspector();
        if (window.matchMedia('(max-width: 760px)').matches) {
          byId('inspector').scrollIntoView({ block: 'nearest' });
        }
      });
      return button;
    });
    if (!labels.length) {
      const message = query ? 'Предметів за цим пошуком немає.' : 'У цій сцені фільтр сховав весь дроп.';
      labels.push(node('p', 'empty-state', message));
    }
    board.replaceChildren(...labels);
  }

  function valueText(value) {
    if (Array.isArray(value)) return value.map((element) => JSON.stringify(element)).join(' ');
    if (typeof value === 'boolean') return value ? 'True' : 'False';
    if (typeof value === 'string') return JSON.stringify(value);
    return String(value);
  }

  function conditionText(condition) {
    const [field, operator, value] = condition;
    return `${field} ${operator} ${valueText(value)}`;
  }

  function addProperty(list, label, value) {
    const row = node('div', 'property-row');
    row.append(node('dt', '', label), node('dd', '', value));
    list.append(row);
  }

  function opacityPercent(hex) {
    const alpha = hex.length === 9 ? Number.parseInt(hex.slice(7), 16) : 255;
    return `${Math.round(100 * alpha / 255)}%`;
  }

  function renderInspector() {
    const entry = entries.find((candidate) => candidate.key === selectedKey);
    inspector.replaceChildren();
    if (!entry) {
      inspector.append(node('p', 'empty-state', 'Вибери або додай предмет.'));
      return;
    }

    const { item, result } = entry;
    const { rule, style } = result;
    inspector.append(node('span', `inspection-chip ${result.visible ? 'shown' : 'concealed'}`, result.visible ? 'Показано' : 'Сховано'));
    const title = node('h3', 'inspection-title', itemName(item));
    inspector.append(title);
    if (rule) {
      inspector.append(node('p', 'inspection-rule', rule.label), node('code', 'inspection-id', rule.id));
    }
    if (rule?.conditions.length) {
      const list = node('ul', 'condition-list');
      for (const condition of rule.conditions) {
        const row = node('li');
        row.append(node('code', 'condition-code', conditionText(condition)));
        list.append(row);
      }
      inspector.append(list);
    }

    const properties = node('dl', 'inspector-list');
    for (const [key, label] of Object.entries(propertyNames)) {
      const value = item[key];
      if (value === undefined || value === null || value === false || value === 0) continue;
      addProperty(properties, label, value === true ? 'Так' : value);
    }
    const footprint = footprintText(item);
    if (footprint) addProperty(properties, 'Місце в табі', footprint);
    if (style) {
      addProperty(properties, 'SetFontSize', style.fontSize);
      addProperty(properties, 'Непрозорість плашки', opacityPercent(style.background));
      addProperty(properties, 'Непрозорість рамки', opacityPercent(style.border));
    }
    if (style?.icon) addProperty(properties, 'Іконка', `${style.icon.color} · ${style.icon.shape}`);
    if (style?.beam) addProperty(properties, 'Промінь', `${style.beam.color} · ${style.beam.temporary ? 'тимчасовий' : 'постійний'}`);
    if (style?.sound) addProperty(properties, 'Звук', `№${style.sound.id} · гучність ${style.sound.volume}`);
    inspector.append(properties);

    if (style?.sound) {
      const play = node('button', 'button secondary compact', `▶ Почути сигнал №${style.sound.id}`);
      play.type = 'button';
      play.addEventListener('click', () => playSound(style.sound));
      inspector.append(play);
    }
    if (entry.custom) {
      const remove = node('button', 'button quiet compact', 'Прибрати свій тест');
      remove.type = 'button';
      remove.addEventListener('click', () => {
        customItems = customItems.filter(({ key }) => key !== entry.key);
        refreshScene();
      });
      inspector.append(remove);
    }
  }

  function renderRuleTable() {
    const query = byId('rules-search').value.trim().toLocaleLowerCase();
    const matched = compiled.rules.map((rule, index) => ({ rule, index })).filter(({ rule }) => {
      const text = [rule.id, rule.label, rule.action, ...rule.conditions.map(conditionText)].join(' ');
      return text.toLocaleLowerCase().includes(query);
    });
    byId('rule-count').textContent = `${matched.length} із ${compiled.rules.length} правил у порядку перевірки.`;
    const rows = matched.map(({ rule, index }) => {
      const row = node('details', 'rule-row');
      const summary = node('summary', 'rule-summary');
      summary.append(node('span', 'rule-order', String(index + 1).padStart(2, '0')));
      summary.append(node('span', `rule-action ${rule.action === 'Hide' ? 'concealed' : 'shown'}`, rule.action));
      summary.append(node('span', 'rule-label', rule.label), node('code', 'rule-id', rule.id));
      row.append(summary);
      const details = node('div', 'rule-details');
      const conditions = rule.conditions.map(conditionText).join('\n');
      details.append(node('pre', 'code-panel', conditions || 'Будь-який предмет, що дійшов до цього правила.'));
      if (rule.style) {
        const styleId = typeof rule.style === 'string' ? rule.style : rule.styleId;
        if (styleId) details.append(node('p', 'panel-caption', `Стиль: ${styleId}`));
      }
      row.append(details);
      return row;
    });
    byId('rule-table').replaceChildren(...(rows.length ? rows : [node('p', 'empty-state', 'За цим пошуком правил немає.')]));
  }

  async function playSound(sound) {
    try {
      if (soundPlayer) soundPlayer.pause();
      const player = new Audio(`https://www.filterblade.xyz/assets/sounds/AlertSound${Number(sound.id)}.mp3`);
      soundPlayer = player;
      player.volume = Math.max(0, Math.min(1, sound.volume / 300));
      await player.play();
      tell('');
    } catch {
      tell('Зразок FilterBlade недоступний. Для прослуховування в браузері потрібне підключення.', 'status', true);
    }
  }

  function fileName() {
    const { profile, build, theme } = compiled.options;
    return `poe2-${profile}-${build}-${theme}`.replace(/[^a-z0-9_-]/gi, '-') + '.filter';
  }

  function download(filename, text, mimeType) {
    const objectUrl = URL.createObjectURL(new Blob([text], { type: mimeType }));
    const link = node('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  function downloadFilter() {
    download(fileName(), compiled.text, 'text/plain;charset=utf-8');
  }

  function configSnapshot() {
    return { ...data, defaults: { ...compiled.options } };
  }

  function updateConfigText() {
    editorSnapshot = JSON.stringify(configSnapshot(), null, 2);
    editor.value = editorSnapshot;
  }

  function readConfig(text) {
    try {
      adoptConfig(JSON.parse(text));
      updateConfigText();
      tell('Конфігурацію застосовано.', 'config-status');
    } catch (error) {
      tell(`Конфігурація містить помилку. ${error.message}`, 'config-status', true);
    }
  }

  function addCustomItem(event) {
    event.preventDefault();
    const values = new FormData(customForm);
    const item = {
      name: values.get('BaseType').trim(),
      BaseType: values.get('BaseType').trim(),
      Class: values.get('Class').trim(),
      Rarity: values.get('Rarity'),
      Identified: values.has('Identified'),
      Corrupted: values.has('Corrupted'),
      Mirrored: values.has('Mirrored'),
    };
    if (!item.BaseType || !item.Class) {
      tell('Заповни BaseType і Class.', 'custom-status', true);
      return;
    }
    for (const key of ['ItemLevel', 'GemLevel', 'WaystoneTier', 'StackSize', 'UnidentifiedItemTier', 'Width', 'Height', 'Sockets', 'Quality']) {
      const value = values.get(key);
      if (value !== '') item[key] = Number(value);
    }
    const key = `custom-${Date.now()}-${customItems.length}`;
    customItems.push({ key, item });
    selectedKey = key;
    byId('preview-search').value = '';
    const { visible } = engine.evaluate(compiled.rules, { ...item, AreaLevel: Number(areaInput.value), ItemLevel: item.ItemLevel ?? Number(areaInput.value) });
    if (!visible) byId('show-hidden').checked = true;
    customDialog.close();
    refreshScene();
  }

  for (const control of Object.values(controls)) control.addEventListener('change', updateSettings);
  for (const tab of tabs) tab.addEventListener('click', () => showTab(tab));
  byId('preview-tab').parentElement.addEventListener('keydown', (event) => {
    const index = tabs.indexOf(event.target);
    if (index === -1) return;
    const keys = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 };
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    const tab = tabs[keys[event.key]];
    showTab(tab);
    tab.focus();
  });

  const groundButtons = [...document.querySelectorAll('button[data-ground]')];
  for (const button of groundButtons) button.addEventListener('click', () => {
    board.dataset.ground = button.dataset.ground;
    for (const option of groundButtons) option.setAttribute('aria-pressed', String(option === button));
  });
  scenarioSelect.addEventListener('change', configureScenario);
  areaInput.addEventListener('change', refreshScene);
  currencyAreaInput.addEventListener('change', () => {
    areaInput.value = currencyAreaInput.value;
    refreshScene();
  });
  byId('open-currency').addEventListener('click', () => {
    const tab = byId('currency-tab');
    showTab(tab);
    tab.focus();
  });
  byId('preview-search').addEventListener('input', renderBoard);
  showHidden.addEventListener('change', renderBoard);
  byId('rules-search').addEventListener('input', renderRuleTable);

  byId('download-filter').addEventListener('click', downloadFilter);
  byId('download-output').addEventListener('click', downloadFilter);
  byId('open-output').addEventListener('click', () => {
    filterCode.value = compiled.text;
    byId('output-name').textContent = fileName();
    tell('', 'output-status');
    outputDialog.showModal();
  });
  byId('copy-filter').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(compiled.text);
      tell('Скопійовано.', 'output-status');
    } catch {
      filterCode.focus();
      filterCode.select();
      const copied = document.execCommand('copy');
      tell(copied ? 'Скопійовано.' : 'Текст виділено. Натисни Ctrl+C або ⌘C.', 'output-status');
    }
  });

  byId('apply-config').addEventListener('click', () => readConfig(editor.value));
  byId('export-config').addEventListener('click', () => download('poe2-filter-config.json', JSON.stringify(configSnapshot(), null, 2) + '\n', 'application/json'));
  byId('open-import').addEventListener('click', () => byId('import-config').click());
  byId('import-config').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      editor.value = await file.text();
      readConfig(editor.value);
    } catch (error) {
      tell(`Не вдалося прочитати файл. ${error.message}`, 'config-status', true);
    } finally {
      event.target.value = '';
    }
  });
  byId('reset-config').addEventListener('click', () => {
    adoptConfig(initialData);
    updateConfigText();
    tell('Початкову конфігурацію відновлено.', 'config-status');
  });

  byId('open-custom').addEventListener('click', () => {
    customForm.reset();
    customBaseExample = undefined;
    tell('', 'custom-status');
    customDialog.showModal();
  });
  byId('close-custom').addEventListener('click', () => customDialog.close());
  byId('cancel-custom').addEventListener('click', () => customDialog.close());
  customForm.addEventListener('submit', addCustomItem);
  customForm.elements.BaseType.addEventListener('change', () => {
    const baseType = customForm.elements.BaseType.value.trim().toLowerCase();
    const matches = Object.values(data.scenarios).flatMap((scenario) => scenario.items)
      .filter((item) => item.BaseType.toLowerCase() === baseType);
    const example = matches.find((item) => item.Width !== undefined && item.Height !== undefined) ?? matches[0];
    for (const key of ['Class', 'Width', 'Height']) {
      const input = customForm.elements[key];
      if (!input.value || input.value === String(customBaseExample?.[key] ?? '')) input.value = example?.[key] ?? '';
    }
    customBaseExample = example;
  });

  try {
    adoptConfig(initialData);
  } catch (error) {
    tell(`Не вдалося завантажити майстерню. ${error.message}`, 'status', true);
  }
})();
