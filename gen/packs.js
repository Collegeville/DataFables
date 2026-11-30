// Domain packs: tables from one field, with the problems that field really has. The general pack
// (employees, orders, readings) is in domains.js. See domains.js for what each column setting means.
//
// What a pack must keep true, beyond the checks every table passes: placeholder codes are ones the
// field uses (99 and 88 in surveys, 65535 from a 16-bit device), kept apart from out-of-range
// values. Values that are often both, such as 0 and -1, are used as neither. Every out-of-range
// value is also impossible in itself (a negative count, 101%, hour 25), so no player has to know
// where a plausible range ends; `limits` says why, and a test checks it.
(function (DataFables) {
  'use strict';

const { addDays } = DataFables;
const { randomDate, uniqueNames } = DataFables;

const pad = (n, width) => String(n).padStart(width, '0');
const nextId = (prefix, width) => (rows, rng, level) => {
  const max = Math.max(...rows.map((r) => Number(r[0].slice(prefix.length))));
  return `${prefix}${pad(max + (level === 'easy' ? rng.int(40, 80) : 1), width)}`;
};
// n values from a list, each used about equally often, in random order.
const spread = (rng, values, n) => rng.shuffle(Array.from({ length: n }, (_, i) => values[i % values.length]));

const datesInOrder = (rng, from, to, n) => Array.from({ length: n }, () => randomDate(rng, from, to)).sort();

// Rows that may follow from an earlier row of the same kind (an order that replaces one, a sample
// split from one): [id, kind, ref]. Each row is followed at most once, and some rows follow none.
function chained(rng, n, kinds, idOf) {
  const free = new Map(); // kind -> the latest row of that kind, not followed yet
  return kinds.map((kind, i) => {
    const before = free.get(kind);
    const ref = before !== undefined && rng.next() < 0.75 ? idOf(before) : '';
    free.set(kind, i);
    return [idOf(i), kind, ref];
  });
}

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
      name: 'pm25', kind: 'decimal', decimals: 1, range: [3, 34], valid: [0, 500], rare: [110, 240], limits: 'amount',
      sentinels: { easy: ['-999.0'], hard: ['-99.9'] },
      outliers: { easy: ['-140.0'], hard: ['-14.2', '-0.6'] },
      unitForms: [(v) => `${v} µg/m³`, (v) => `${v}ug`],
    },
    {
      name: 'co2_ppm', kind: 'int', range: [405, 950], valid: [0, 10000], rare: [2400, 4200], limits: 'amount',
      sentinels: { easy: ['-999'], hard: ['65535'] },
      outliers: { easy: ['-480'], hard: ['-52', '-7'] },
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
      name: 'battery_pct', kind: 'int', range: [35, 98], valid: [0, 100], rare: [2, 9], limits: 'percent',
      sentinels: { easy: ['-999'], hard: ['255'] },
      outliers: { easy: ['430', '-60'], hard: ['101', '-2'] },
    },
    {
      name: 'signal_db', kind: 'decimal', decimals: 1, range: [-88, -45], valid: [-130, 0], rare: [-124, -115], limits: 'signal strength',
      sentinels: { easy: ['999.0'], hard: ['127.0'] },
      outliers: { easy: ['-410.0', '62.5'], hard: ['7.4', '0.8'] },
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
  noun: 'the total pumped',
  entity: 'readings',
  mergeKey: 'pump',
  columns: [
    { name: 'read_id', kind: 'id', prefix: 'P-', pattern: /^P-\d{3}$/ },
    { name: 'pump', kind: 'category', values: ['North', 'South', 'Spare'] },
    { name: 'read_date', kind: 'date', droppable: true },
    {
      name: 'pumped_l', kind: 'decimal', decimals: 1, range: [40, 95], valid: [0, 250], rare: [170, 225], limits: 'amount',
      sentinels: { easy: ['-999.0'], hard: ['-99.9'] },
      outliers: { easy: ['-175.5'], hard: ['-12.6', '-3.4'] },
      unitForms: [(v) => `${v} L`, (v) => `${v}L`],
    },
    {
      name: 'run_minutes', kind: 'int', range: [180, 340], valid: [0, 1440], rare: [640, 820], limits: 'minutes in a day',
      sentinels: { easy: ['-999'], hard: ['9999'] },
      outliers: { easy: ['4100', '-250'], hard: ['1455', '-12'] },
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
      name: 'age', kind: 'int', range: [19, 68], valid: [16, 105], rare: [91, 98], limits: 'age',
      sentinels: { easy: ['999'], hard: ['-99'] },
      outliers: { easy: ['430', '-40'], hard: ['214', '187'] },
    },
    {
      name: 'rating_1_to_7', kind: 'int', range: [3, 7], valid: [1, 7], rare: [1, 1], limits: '1 to 7',
      sentinels: { easy: ['99'], hard: ['88'] },
      outliers: { easy: ['45', '-5'], hard: ['8'] },
    },
    {
      name: 'minutes', kind: 'decimal', decimals: 1, range: [4, 22], valid: [0.5, 240], rare: [95, 170], limits: 'amount',
      sentinels: { easy: ['-99.0'], hard: ['-88.0'] },
      outliers: { easy: ['-29.0'], hard: ['-4.5', '-0.8'] },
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
      name: 'surveys_done', kind: 'int', range: [1, 24], valid: [0, 120], rare: [70, 110], limits: 'amount',
      sentinels: { easy: ['999'], hard: ['-99'] },
      outliers: { easy: ['-30'], hard: ['-5', '-3'] },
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
      name: 'sleep_hours', kind: 'decimal', decimals: 1, range: [5, 9.5], valid: [0, 24], rare: [12.5, 15.5], limits: 'hours in a day',
      sentinels: { easy: ['-99.0'], hard: ['99.9'] },
      outliers: { easy: ['78.0', '-6.5'], hard: ['25.5', '-0.5'] },
      unitForms: [(v) => `${v} h`, (v) => `${v} hours`],
    },
    {
      name: 'travel_minutes', kind: 'int', range: [10, 120], valid: [0, 1440], rare: [310, 480], limits: 'minutes in a day',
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

// ---------- health records

const visits = {
  id: 'visits', pack: 'health',
  title: 'Clinic visits',
  noun: 'the number of visits',
  entity: 'visits',
  mergeKey: 'clinic',
  columns: [
    { name: 'visit_id', kind: 'id', prefix: 'V', pattern: /^V\d{4}$/ },
    { name: 'clinic', kind: 'category', values: ['East', 'Lake', 'Main', 'West'] },
    { name: 'visit_date', kind: 'date', droppable: true },
    {
      name: 'temp_c', kind: 'decimal', decimals: 1, range: [36.1, 37.5], valid: [25, 45], rare: [39.5, 40.8], limits: 'body temperature',
      sentinels: { easy: ['-999.0'], hard: ['-99.9'] },
      outliers: { easy: ['370.0', '3.7'], hard: ['98.6', '60.2'] },
      unitForms: [(v) => `${v} °C`, (v) => `${v}C`],
    },
    {
      name: 'oxygen_pct', kind: 'int', range: [94, 100], valid: [0, 100], rare: [78, 86], limits: 'percent',
      sentinels: { easy: ['999'], hard: ['-99'] },
      outliers: { easy: ['980', '-9'], hard: ['101', '-3'] },
    },
    { name: 'reason', kind: 'category', values: ['Checkup', 'Followup', 'Injury', 'Vaccine'], droppable: true },
  ],
  generate(rng, n) {
    let day = randomDate(rng, '2025-01-01', '2025-10-31');
    const where = spread(rng, this.columns[1].values, n);
    return Array.from({ length: n }, (_, i) => {
      day = addDays(day, rng.int(0, 2));
      return [`V${4001 + i}`, where[i], day, rng.float(36.1, 37.5, 1), String(rng.int(94, 100)), rng.pick(this.columns[5].values)];
    });
  },
};

const meds = {
  id: 'meds', pack: 'health',
  title: 'Medication orders',
  noun: 'the amount ordered',
  entity: 'orders',
  mergeKey: 'drug',
  columns: [
    { name: 'order_id', kind: 'id', prefix: 'M-', pattern: /^M-\d{3}$/ },
    { name: 'drug', kind: 'category', values: ['Alvorin', 'Betamex', 'Corvine', 'Deltrol'] },
    { name: 'ordered_on', kind: 'date', droppable: true },
    {
      name: 'amount_mg', kind: 'int', range: [11, 198], valid: [0, 5000], rare: [800, 1500], limits: 'amount',
      sentinels: { easy: ['-999'], hard: ['9999'] },
      outliers: { easy: ['-253'], hard: ['-14', '-6'] },
    },
    { name: 'replaces_id', kind: 'ref', refersTo: 'order_id', optional: true },
  ],
  blankReason: (row) => `${row[0]} is a first order and replaces nothing`,
  invented: 'an earlier order',
  generate(rng, n) {
    const drugs = spread(rng, this.columns[1].values, n);
    const dates = datesInOrder(rng, '2025-01-01', '2025-11-30', n);
    return chained(rng, n, drugs, (i) => `M-${pad(101 + i, 3)}`).map(([id, drug, ref], i) => [id, drug, dates[i], String(rng.int(11, 198)), ref]);
  },
  nextUnusedId: nextId('M-', 3),
};

const bloods = {
  id: 'bloods', pack: 'health',
  title: 'Blood tests',
  noun: 'the number of tests',
  entity: 'tests',
  mergeKey: 'ward',
  columns: [
    { name: 'test_id', kind: 'id', prefix: 'B', pattern: /^B\d{3}$/ },
    { name: 'ward', kind: 'category', values: ['Amber', 'Blue', 'Green'] },
    { name: 'drawn_on', kind: 'date', droppable: true },
    {
      name: 'glucose_mmol', kind: 'decimal', decimals: 1, range: [4, 7.4], valid: [0, 100], rare: [18, 27], limits: 'amount',
      sentinels: { easy: ['-999.0'], hard: ['-99.9'] },
      outliers: { easy: ['-54.0'], hard: ['-5.4', '-0.4'] },
      unitForms: [(v) => `${v} mmol/L`, (v) => `${v}mmol`],
    },
    {
      name: 'hematocrit_pct', kind: 'int', range: [35, 50], valid: [0, 100], rare: [16, 23], limits: 'percent',
      sentinels: { easy: ['999'], hard: ['-99'] },
      outliers: { easy: ['430', '-40'], hard: ['101', '-2'] },
    },
  ],
  generate(rng, n) {
    const start = randomDate(rng, '2025-01-01', '2025-11-30');
    const wards = spread(rng, this.columns[1].values, n);
    return Array.from({ length: n }, (_, i) => [`B${501 + i}`, wards[i], addDays(start, i), rng.float(4, 7.4, 1), String(rng.int(35, 50))]);
  },
};

// ---------- finance

const claims = {
  id: 'claims', pack: 'finance',
  title: 'Expense claims',
  noun: 'total spending',
  entity: 'claims',
  mergeKey: 'team',
  columns: [
    { name: 'claim_id', kind: 'id', prefix: 'C-', pattern: /^C-\d{4}$/ },
    { name: 'team', kind: 'category', values: ['Design', 'Field', 'Office', 'Research'] },
    { name: 'spent_on', kind: 'date', droppable: true },
    {
      name: 'cost', kind: 'decimal', decimals: 2, range: [8, 240], valid: [0.01, 50000], rare: [1800, 3900], limits: 'amount',
      sentinels: { easy: ['-999.00'], hard: ['99999.99'] },
      outliers: { easy: ['-164.50'], hard: ['-12.40', '-0.85'] },
      unitForms: [(v) => `$${v}`, (v) => `${v} USD`],
    },
    {
      name: 'tax_pct', kind: 'int', range: [5, 20], valid: [0, 100], rare: [33, 38], limits: 'percent',
      sentinels: { easy: ['999'], hard: ['-99'] },
      outliers: { easy: ['170', '-20'], hard: ['101', '-2'] },
    },
    { name: 'state', kind: 'category', values: ['Approved', 'Paid', 'Waiting'], droppable: true },
  ],
  generate(rng, n) {
    let day = randomDate(rng, '2025-01-01', '2025-10-31');
    const teams = spread(rng, this.columns[1].values, n);
    return Array.from({ length: n }, (_, i) => {
      day = addDays(day, rng.int(0, 3));
      return [`C-${3001 + i}`, teams[i], day, rng.float(8, 240, 2), String(rng.int(5, 20)), rng.pick(this.columns[5].values)];
    });
  },
};

const accounts = {
  id: 'accounts', pack: 'finance',
  title: 'Chart of accounts',
  noun: 'the number of accounts',
  entity: 'accounts',
  mergeKey: 'branch',
  columns: [
    { name: 'account_id', kind: 'id', prefix: 'L', pattern: /^L\d{3}$/ },
    { name: 'branch', kind: 'category', values: ['Central', 'Coastal', 'Northern', 'Southern'] },
    { name: 'opened', kind: 'date', droppable: true },
    {
      name: 'checked_pct', kind: 'int', range: [55, 99], valid: [0, 100], rare: [4, 15], limits: 'percent',
      sentinels: { easy: ['-999'], hard: ['255'] },
      outliers: { easy: ['430', '-60'], hard: ['101', '-2'] },
    },
    { name: 'parent_id', kind: 'ref', refersTo: 'account_id', optional: true },
  ],
  blankReason: (row) => `${row[0]} is the top account and belongs to no other`,
  invented: 'a parent account',
  generate(rng, n) {
    const branches = spread(rng, this.columns[1].values, n);
    const opened = datesInOrder(rng, '2012-01-01', '2025-06-30', n);
    return Array.from({ length: n }, (_, i) => [`L${401 + i}`, branches[i], opened[i], String(rng.int(55, 99)), i === 0 ? '' : `L${401 + rng.int(0, Math.min(i - 1, 3))}`]);
  },
  nextUnusedId: nextId('L', 3),
};

const payments = {
  id: 'payments', pack: 'finance',
  title: 'Card payments',
  noun: 'total sales',
  entity: 'payments',
  mergeKey: 'shop',
  columns: [
    { name: 'payment_id', kind: 'id', prefix: 'K', pattern: /^K\d{4}$/ },
    { name: 'shop', kind: 'category', values: ['Bakery', 'Books', 'Garden', 'Toys'] },
    { name: 'paid_on', kind: 'date' },
    {
      name: 'price', kind: 'decimal', decimals: 2, range: [3, 90], valid: [0.01, 50000], rare: [600, 1400], limits: 'amount',
      sentinels: { easy: ['-999.00'], hard: ['99999.99'] },
      outliers: { easy: ['-45.00'], hard: ['-7.25', '-0.60'] },
      unitForms: [(v) => `$${v}`, (v) => `${v} USD`],
    },
    {
      name: 'hour_24', kind: 'int', range: [9, 20], valid: [0, 23], rare: [2, 5], limits: 'hour',
      sentinels: { easy: ['999'], hard: ['99'] },
      outliers: { easy: ['54', '-6'], hard: ['25', '26'] },
    },
  ],
  generate(rng, n) {
    let day = randomDate(rng, '2025-01-01', '2025-10-31');
    const shops = spread(rng, this.columns[1].values, n);
    return Array.from({ length: n }, (_, i) => {
      day = addDays(day, rng.int(0, 2));
      return [`K${6001 + i}`, shops[i], day, rng.float(3, 90, 2), String(rng.int(9, 20))];
    });
  },
};

// ---------- lab experiments

const titrations = {
  id: 'titrations', pack: 'lab',
  title: 'Titration runs',
  noun: 'the number of runs',
  entity: 'runs',
  mergeKey: 'bench',
  columns: [
    { name: 'run_id', kind: 'id', prefix: 'T-', pattern: /^T-\d{3}$/ },
    { name: 'bench', kind: 'category', values: ['Alpha', 'Beta', 'Gamma'] },
    { name: 'run_date', kind: 'date', droppable: true },
    {
      name: 'volume_ml', kind: 'decimal', decimals: 1, range: [12, 34], valid: [0, 1000], rare: [72, 96], limits: 'amount',
      sentinels: { easy: ['-999.0'], hard: ['-99.9'] },
      outliers: { easy: ['-240.0'], hard: ['-8.5', '-0.7'] },
      unitForms: [(v) => `${v} mL`, (v) => `${v}ml`],
    },
    {
      name: 'yield_pct', kind: 'int', range: [58, 94], valid: [0, 100], rare: [6, 18], limits: 'percent',
      sentinels: { easy: ['999'], hard: ['-99'] },
      outliers: { easy: ['640', '-40'], hard: ['101', '-3'] },
    },
  ],
  generate(rng, n) {
    const start = randomDate(rng, '2025-01-01', '2025-11-30');
    const benches = spread(rng, this.columns[1].values, n);
    return Array.from({ length: n }, (_, i) => [`T-${pad(i + 1, 3)}`, benches[i], addDays(start, i), rng.float(12, 34, 1), String(rng.int(58, 94))]);
  },
};

const samples = {
  id: 'samples', pack: 'lab',
  title: 'Sample register',
  noun: 'the number of samples',
  entity: 'samples',
  mergeKey: 'material',
  columns: [
    { name: 'sample_id', kind: 'id', prefix: 'X', pattern: /^X\d{3}$/ },
    { name: 'material', kind: 'category', values: ['Basalt', 'Granite', 'Marble', 'Slate'] },
    { name: 'logged_on', kind: 'date', droppable: true },
    {
      name: 'purity_pct', kind: 'decimal', decimals: 1, range: [86, 99.5], valid: [0, 100], rare: [41, 54], limits: 'percent',
      sentinels: { easy: ['-999.0'], hard: ['-99.9'] },
      outliers: { easy: ['940.0', '-71.5'], hard: ['100.6', '-0.4'] },
      unitForms: [(v) => `${v}%`, (v) => `${v} pct`],
    },
    { name: 'split_from', kind: 'ref', refersTo: 'sample_id', optional: true },
  ],
  blankReason: (row) => `${row[0]} was collected directly, not split from another sample`,
  invented: 'a parent sample',
  generate(rng, n) {
    const kinds = spread(rng, this.columns[1].values, n);
    const dates = datesInOrder(rng, '2024-01-01', '2025-11-30', n);
    return chained(rng, n, kinds, (i) => `X${701 + i}`).map(([id, kind, ref], i) => [id, kind, dates[i], rng.float(86, 99.5, 1), ref]);
  },
  nextUnusedId: nextId('X', 3),
};

const plates = {
  id: 'plates', pack: 'lab',
  title: 'Culture plates',
  noun: 'the number of plates',
  entity: 'plates',
  mergeKey: 'medium',
  columns: [
    { name: 'plate_id', kind: 'id', prefix: 'N-', pattern: /^N-\d{3}$/ },
    { name: 'medium', kind: 'category', values: ['Agar', 'Broth', 'Gel'] },
    { name: 'read_on', kind: 'date', droppable: true },
    {
      name: 'colonies', kind: 'int', range: [12, 180], valid: [0, 5000], rare: [420, 640], limits: 'amount',
      sentinels: { easy: ['-999'], hard: ['9999'] },
      outliers: { easy: ['-145'], hard: ['-12', '-4'] },
    },
    {
      name: 'cover_pct', kind: 'decimal', decimals: 1, range: [4, 70], valid: [0, 100], rare: [92, 99], limits: 'percent',
      sentinels: { easy: ['-999.0'], hard: ['-99.9'] },
      outliers: { easy: ['640.0', '-31.5'], hard: ['100.8', '-0.6'] },
      unitForms: [(v) => `${v}%`, (v) => `${v} pct`],
    },
  ],
  generate(rng, n) {
    const start = randomDate(rng, '2025-01-01', '2025-11-30');
    const media = spread(rng, this.columns[1].values, n);
    return Array.from({ length: n }, (_, i) => [`N-${pad(i + 1, 3)}`, media[i], addDays(start, i), String(rng.int(12, 180)), rng.float(4, 70, 1)]);
  },
};

const PACK_DOMAINS = {
  air, gear, pumps, survey, panel, diary,
  visits, meds, bloods, claims, accounts, payments, titrations, samples, plates,
};
const PACKS = {
  sensor: ['air', 'gear', 'pumps'], survey: ['survey', 'panel', 'diary'],
  health: ['visits', 'meds', 'bloods'], finance: ['claims', 'accounts', 'payments'], lab: ['titrations', 'samples', 'plates'],
};

Object.assign(DataFables, { PACK_DOMAINS, PACKS });
})(typeof module === 'object' && module.exports
  ? (require('./dates.js'), require('./domain-tools.js'), (module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
