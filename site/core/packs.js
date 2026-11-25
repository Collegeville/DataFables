// Domain packs: tables from one field, with the problems that field really has. The general pack
// (employees, orders, readings) is in domains.js. See domains.js for what each column setting means.
//
// What a pack must keep true, beyond the checks every table passes: placeholder codes are ones the
// field uses (99 and 88 in surveys, 65535 from a 16-bit device), and out-of-range values are
// impossible in themselves (a battery at 130%), so the two can be
// told apart. Values that are often both, such as 0 and -1, are used as neither.
import { addDays } from './dates.js';
import { randomDate, uniqueNames } from './domain-tools.js';

const pad = (n, width) => String(n).padStart(width, '0');
const nextId = (prefix, width) => (rows, rng, level) => {
  const max = Math.max(...rows.map((r) => Number(r[0].slice(prefix.length))));
  return `${prefix}${pad(max + (level === 'easy' ? rng.int(40, 80) : 1), width)}`;
};
// n values from a list, each used about equally often, in random order.
const spread = (rng, values, n) => rng.shuffle(Array.from({ length: n }, (_, i) => values[i % values.length]));

const datesInOrder = (rng, from, to, n) => Array.from({ length: n }, () => randomDate(rng, from, to)).sort();

// ---------- sensor data

const air = {
  id: 'air', pack: 'sensor',
  title: 'Air quality log',
  noun: 'daily averages and alerts',
  entity: 'log entries',
  mergeKey: 'site',
  columns: [
    { name: 'log_id', kind: 'id', prefix: 'A-', pattern: /^A-\d{3}$/ },
    { name: 'site', kind: 'category', values: ['Harbor', 'School', 'Market', 'Park'], droppable: true },
    { name: 'log_date', kind: 'date' },
    {
      name: 'pm25', kind: 'decimal', decimals: 1, range: [3, 34], valid: [0, 500], rare: [110, 240],
      sentinels: { easy: ['-999.0'], hard: ['-99.9'] },
      outliers: { easy: ['1870.0', '-14.2'], hard: ['512.4', '-0.6'] },
      unitForms: [(v) => `${v} µg/m³`, (v) => `${v}ug`],
    },
    {
      name: 'co2_ppm', kind: 'int', range: [405, 950], valid: [300, 10000], rare: [2400, 4200],
      sentinels: { easy: ['-999'], hard: ['65535'] },
      outliers: { easy: ['48200', '7'], hard: ['10450', '270'] },
    },
  ],
  generate(rng, n) {
    const start = randomDate(rng, '2025-01-01', '2025-11-30');
    const sites = spread(rng, this.columns[1].values, n);
    return Array.from({ length: n }, (_, i) => [`A-${pad(i + 1, 3)}`, sites[i], addDays(start, i), rng.float(3, 34, 1), String(rng.int(405, 950))]);
  },
};

const gear = {
  id: 'gear', pack: 'sensor',
  title: 'Sensor network',
  noun: 'the count of working sensors',
  entity: 'sensors',
  mergeKey: 'model',
  columns: [
    { name: 'sensor_id', kind: 'id', prefix: 'S', pattern: /^S\d{3}$/ },
    { name: 'model', kind: 'category', values: ['Aero', 'Hydro', 'Terra', 'Volt'] },
    { name: 'installed', kind: 'date', droppable: true },
    {
      name: 'battery_pct', kind: 'int', range: [35, 98], valid: [0, 100], rare: [2, 9],
      sentinels: { easy: ['-999'], hard: ['255'] },
      outliers: { easy: ['430', '-60'], hard: ['101', '-2'] },
    },
    {
      name: 'signal_db', kind: 'decimal', decimals: 1, range: [-88, -45], valid: [-130, 0], rare: [-124, -115],
      sentinels: { easy: ['999.0'], hard: ['127.0'] },
      outliers: { easy: ['-410.0', '62.5'], hard: ['-131.5', '0.8'] },
      unitForms: [(v) => `${v} dB`, (v) => `${v}dB`],
      droppable: true,
    },
    { name: 'relay_id', kind: 'ref', refersTo: 'sensor_id', optional: true },
  ],
  blankReason: (row) => `${row[0]} talks to the base station itself and needs no relay`,
  invented: 'a link',
  generate(rng, n) {
    const models = spread(rng, this.columns[1].values, n);
    // In order of installation, so no sensor relays through one that came later.
    const installed = datesInOrder(rng, '2019-01-01', '2025-10-31', n);
    return Array.from({ length: n }, (_, i) => [
      `S${201 + i}`, models[i], installed[i], String(rng.int(35, 98)), rng.float(-88, -45, 1),
      i === 0 ? '' : `S${201 + rng.int(0, Math.min(i - 1, 3))}`,
    ]);
  },
  nextUnusedId: nextId('S', 3),
};

const pumps = {
  id: 'pumps', pack: 'sensor',
  title: 'Pump monitor',
  noun: 'total flow',
  entity: 'readings',
  mergeKey: 'pump',
  columns: [
    { name: 'read_id', kind: 'id', prefix: 'P-', pattern: /^P-\d{3}$/ },
    { name: 'pump', kind: 'category', values: ['North', 'South', 'Spare'] },
    { name: 'read_date', kind: 'date', droppable: true },
    {
      name: 'flow_lpm', kind: 'decimal', decimals: 1, range: [40, 95], valid: [0, 250], rare: [170, 225],
      sentinels: { easy: ['-999.0'], hard: ['-99.9'] },
      outliers: { easy: ['940.0', '-75.5'], hard: ['256.5', '-3.4'] },
      unitForms: [(v) => `${v} L/min`, (v) => `${v}L`],
    },
    {
      name: 'pressure_kpa', kind: 'int', range: [180, 340], valid: [0, 900], rare: [640, 820],
      sentinels: { easy: ['-999'], hard: ['9999'] },
      outliers: { easy: ['4100', '-250'], hard: ['915', '-12'] },
    },
    { name: 'state', kind: 'category', values: ['Running', 'Starting', 'Stopping'], droppable: true },
  ],
  generate(rng, n) {
    const start = randomDate(rng, '2025-01-01', '2025-11-30');
    const which = spread(rng, this.columns[1].values, n);
    return Array.from({ length: n }, (_, i) => [
      `P-${pad(i + 1, 3)}`, which[i], addDays(start, i), rng.float(40, 95, 1), String(rng.int(180, 340)), rng.pick(this.columns[5].values),
    ]);
  },
};

// ---------- survey data

const survey = {
  id: 'survey', pack: 'survey',
  title: 'Survey responses',
  noun: 'the number of people who answered',
  entity: 'people',
  mergeKey: 'region',
  columns: [
    { name: 'response_id', kind: 'id', prefix: 'Q', pattern: /^Q\d{4}$/ },
    { name: 'region', kind: 'category', values: ['Coast', 'Hills', 'Plains', 'Valley'] },
    { name: 'answered_on', kind: 'date', droppable: true },
    {
      name: 'age', kind: 'int', range: [19, 68], valid: [16, 105], rare: [91, 98],
      sentinels: { easy: ['999'], hard: ['-9'] },
      outliers: { easy: ['430', '4'], hard: ['118', '14'] },
    },
    {
      name: 'rating_1_to_7', kind: 'int', range: [3, 7], valid: [1, 7], rare: [1, 1],
      sentinels: { easy: ['99'], hard: ['88'] },
      outliers: { easy: ['45', '-5'], hard: ['8'] },
    },
    {
      name: 'minutes', kind: 'decimal', decimals: 1, range: [4, 22], valid: [0.5, 240], rare: [95, 170],
      sentinels: { easy: ['-99.0'], hard: ['-88.0'] },
      outliers: { easy: ['2900.0'], hard: ['251.5', '0.1'] },
      unitForms: [(v) => `${v} min`, (v) => `${v}m`],
      droppable: true,
    },
  ],
  generate(rng, n) {
    const start = randomDate(rng, '2025-01-01', '2025-10-31');
    const regions = spread(rng, this.columns[1].values, n);
    let day = start;
    return Array.from({ length: n }, (_, i) => {
      day = addDays(day, rng.int(0, 2));
      return [`Q${2001 + i}`, regions[i], day, String(rng.int(19, 68)), String(rng.int(3, 7)), rng.float(4, 22, 1)];
    });
  },
};

const panel = {
  id: 'panel', pack: 'survey',
  title: 'Survey panel',
  noun: 'the size of the panel',
  entity: 'panel members',
  mergeKey: 'name',
  columns: [
    { name: 'member_id', kind: 'id', prefix: 'M', pattern: /^M\d{3}$/ },
    { name: 'name', kind: 'name' },
    { name: 'contact_by', kind: 'category', values: ['Email', 'Mail', 'Phone', 'Visit'], droppable: true },
    { name: 'joined', kind: 'date', droppable: true },
    {
      name: 'surveys_done', kind: 'int', range: [1, 24], valid: [0, 120], rare: [70, 110],
      sentinels: { easy: ['999'], hard: ['-9'] },
      outliers: { easy: ['640', '-30'], hard: ['126', '-3'] },
    },
    { name: 'invited_by', kind: 'ref', refersTo: 'member_id', optional: true },
  ],
  blankReason: (row) => `${row[1]} signed up without an invitation`,
  invented: 'an invitation',
  generate(rng, n) {
    const ways = spread(rng, this.columns[2].values, n);
    // In order of joining, so nobody was invited by someone who joined later.
    const joined = datesInOrder(rng, '2016-01-01', '2023-12-31', n);
    return uniqueNames(rng, n).map((name, i) => [
      `M${301 + i}`, name, ways[i], joined[i], String(rng.int(1, 24)),
      i === 0 ? '' : `M${301 + rng.int(0, Math.min(i - 1, 3))}`,
    ]);
  },
  nextUnusedId: nextId('M', 3),
  // A different member who happens to share a name with `like`.
  namesake(rows, rng, like) {
    const max = Math.max(...rows.map((r) => Number(r[0].slice(1))));
    return [`M${max + 1}`, like[1], rng.pick(this.columns[2].values.filter((v) => v !== like[2])), randomDate(rng, '2024-01-01', '2024-12-31'), String(rng.int(1, 24)), `M${301 + rng.int(0, 3)}`];
  },
};

const diary = {
  id: 'diary', pack: 'survey',
  title: 'Time-use diary',
  noun: 'the days recorded',
  entity: 'diary days',
  mergeKey: 'household',
  columns: [
    { name: 'entry_id', kind: 'id', prefix: 'D-', pattern: /^D-\d{3}$/ },
    { name: 'household', kind: 'category', values: ['Ash', 'Birch', 'Cedar', 'Elm'] },
    { name: 'diary_date', kind: 'date', droppable: true },
    {
      name: 'sleep_hours', kind: 'decimal', decimals: 1, range: [5, 9.5], valid: [0, 24], rare: [12.5, 15.5],
      sentinels: { easy: ['-99.0'], hard: ['99.9'] },
      outliers: { easy: ['78.0', '-6.5'], hard: ['25.5', '-0.5'] },
      unitForms: [(v) => `${v} h`, (v) => `${v} hours`],
    },
    {
      name: 'travel_minutes', kind: 'int', range: [10, 120], valid: [0, 1440], rare: [310, 480],
      sentinels: { easy: ['9999'], hard: ['-99'] },
      outliers: { easy: ['5400', '-80'], hard: ['1455', '-2'] },
    },
    { name: 'day_type', kind: 'category', values: ['Work', 'School', 'Rest'], droppable: true },
  ],
  generate(rng, n) {
    const start = randomDate(rng, '2025-01-01', '2025-11-30');
    const homes = spread(rng, this.columns[1].values, n);
    return Array.from({ length: n }, (_, i) => [
      `D-${pad(i + 1, 3)}`, homes[i], addDays(start, i), rng.float(5, 9.5, 1), String(rng.int(10, 120)), rng.pick(this.columns[5].values),
    ]);
  },
};

export const PACK_DOMAINS = { air, gear, pumps, survey, panel, diary };
export const PACKS = { sensor: ['air', 'gear', 'pumps'], survey: ['survey', 'panel', 'diary'] };
