# PoE 2 Companion

Інструменти для Path of Exile 2. Підсвічують корисний лут під час гри, допомагають оцінити його після підбору та знайти апгрейд для білду.

## Почати

1. Вибери [фільтр для старту ліги](filters/dist/league-start.filter) або [профіль для фарму T15](filters/dist/maps-t15.filter). На сторінці файлу натисни **Download raw file**.
2. У Windows поклади `.filter` у `Documents\My Games\Path of Exile 2` і вибери його в налаштуваннях **Item Filter**.
3. Між зонами чи мапами скористайся [шпаргалкою з оцінки луту](docs/loot/quick-check.md), щоб вибрати між апгрейдом, продажем і крафтом.

[Браузерне прев’ю](https://poe2-companion-filter-review.yevhen-zavoloka.chatgpt.site/) показує, які правила спрацьовують на прикладах дропу. Для локального перегляду відкрий [filters/dist/index.html](filters/dist/index.html) у браузері.

## Збірка фільтрів

Потрібен Node.js 20 або новіший.

```sh
npm --prefix filters run build
npm --prefix filters test
```

[Документація фільтра](filters/README.md) описує конфігурацію, профілі білдів, режим мап і ручну перевірку в клієнті гри. Маршрути прокачки, PoB-експерименти та зважені Trade-запити заплановані як наступні компоненти Companion.
