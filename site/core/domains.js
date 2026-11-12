import { addDays, dayNumber, fromDayNumber } from './dates.js';

const FIRST = ['Ava', 'Liam', 'Noah', 'Mia', 'Sofia', 'Mateo', 'Amara', 'Kenji', 'Priya', 'Omar',
  'Elena', 'Jonah', 'Zara', 'Diego', 'Hana', 'Luca', 'Nia', 'Ravi', 'Ingrid', 'Tomás',
  'Leila', 'Chen', 'Maya', 'Felix', 'Aisha', 'Owen', 'Yuki', 'Sami', 'Iris', 'Kofi'];
const LAST = ['Patel', 'Garcia', 'Kim', 'Nguyen', 'Okafor', 'Rossi', 'Silva', 'Cohen', 'Haddad',
  'Larsen', 'Moreno', 'Tanaka', 'Novak', 'Mensah', 'Dubois', 'Kowalski', 'Reyes', 'Singh',
  'Ito', 'Fischer'];

function uniqueNames(rng, n) {
  const seen = new Set();
  const out = [];
  while (out.length < n) {
    const name = `${rng.pick(FIRST)} ${rng.pick(LAST)}`;
    if (!seen.has(name)) {
      seen.add(name);
      out.push(name);
    }
  }
  return out;
}

function randomDate(rng, from, to) {
  return fromDayNumber(rng.int(dayNumber(from), dayNumber(to)));
}

// Column kinds: id, ref, name, category, date, int, decimal.
// Numeric columns: `range` is what clean data is drawn from; `valid` is the plausibility
// window a validation rule would enforce; `rare` is unusual but valid. Sentinels and
// outliers are split by difficulty.

const employees = {
  id: 'employees',
  title: 'Employee roster',
  noun: 'headcount and payroll',
  entity: 'employees',
  mergeKey: 'name',
  columns: [
    { name: 'emp_id', kind: 'id', prefix: 'E', pattern: /^E\d{3}$/ },
    { name: 'name', kind: 'name' },
    { name: 'dept', kind: 'category', values: ['Sales', 'Engineering', 'Finance', 'Support', 'Marketing'] },
    { name: 'hire_date', kind: 'date' },
    {
      name: 'age', kind: 'int', range: [22, 63], valid: [16, 80], rare: [70, 79],
      sentinels: { easy: ['999'], hard: ['0', '-1'] },
      outliers: { easy: ['212', '3'], hard: ['104', '15'] },
    },
    { name: 'manager_id', kind: 'ref', refersTo: 'emp_id', optional: true },
  ],
  generate(rng, n) {
    const names = uniqueNames(rng, n);
    const depts = this.columns[2].values;
    return names.map((name, i) => [
      `E${101 + i}`,
      name,
      rng.pick(depts),
      randomDate(rng, '2012-01-01', '2025-12-31'),
      String(rng.int(22, 63)),
      i === 0 ? '' : `E${101 + rng.int(0, Math.min(i - 1, 3))}`,
    ]);
  },
  nextUnusedId(rows, rng, level) {
    const max = Math.max(...rows.map((r) => Number(r[0].slice(1))));
    return `E${max + (level === 'easy' ? rng.int(40, 80) : 1)}`;
  },
  // A different employee who happens to share a name with `like`.
  namesake(rows, rng, like) {
    const max = Math.max(...rows.map((r) => Number(r[0].slice(1))));
    return [
      `E${max + 1}`,
      like[1],
      rng.pick(this.columns[2].values.filter((d) => d !== like[2])),
      randomDate(rng, '2012-01-01', '2025-12-31'),
      String(rng.int(22, 63)),
      `E${101 + rng.int(0, 3)}`,
    ];
  },
};

const orders = {
  id: 'orders',
  title: 'Online orders',
  noun: 'revenue and units sold',
  entity: 'orders',
  mergeKey: 'customer',
  columns: [
    { name: 'order_id', kind: 'id', prefix: 'O-', pattern: /^O-\d{4}$/ },
    { name: 'customer', kind: 'name' },
    { name: 'order_date', kind: 'date' },
    {
      name: 'quantity', kind: 'int', range: [1, 12], valid: [1, 1000], rare: [150, 400],
      sentinels: { easy: ['-1'], hard: ['9999'] },
      outliers: { easy: ['-6'], hard: ['0'] },
    },
    {
      name: 'unit_price', kind: 'decimal', decimals: 2, range: [3, 150], valid: [0.01, 5000], rare: [900, 2500],
      sentinels: { easy: ['-1.00'], hard: ['999.99'] },
      outliers: { easy: ['-24.50'], hard: ['0.00'] },
      unitForms: [(v) => `$${v}`, (v) => `${v} USD`],
    },
    { name: 'status', kind: 'category', values: ['Pending', 'Shipped', 'Delivered', 'Returned'] },
  ],
  generate(rng, n) {
    const customers = uniqueNames(rng, 6);
    const start = randomDate(rng, '2025-01-01', '2025-10-31');
    let day = start;
    return Array.from({ length: n }, (_, i) => {
      day = addDays(day, rng.int(0, 3));
      return [
        `O-${1001 + i}`,
        rng.pick(customers),
        day,
        String(rng.int(1, 12)),
        rng.float(3, 150, 2),
        rng.pick(this.columns[5].values),
      ];
    });
  },
};

const readings = {
  id: 'readings',
  title: 'Sensor readings',
  noun: 'daily averages and alerts',
  entity: 'readings',
  mergeKey: 'station',
  columns: [
    { name: 'reading_id', kind: 'id', prefix: 'R-', pattern: /^R-\d{2}$/ },
    { name: 'station', kind: 'category', values: ['Roof', 'Lab', 'Basement', 'Garage'] },
    { name: 'reading_date', kind: 'date' },
    {
      name: 'temp_c', kind: 'decimal', decimals: 1, range: [12, 28], valid: [-40, 60], rare: [36, 45],
      sentinels: { easy: ['-999.0'], hard: ['-99.9'] },
      outliers: { easy: ['88.0'], hard: ['61.5', '-45.0'] },
      unitForms: [(v) => `${v} °C`, (v) => `${v}C`],
    },
    {
      name: 'humidity_pct', kind: 'int', range: [25, 80], valid: [0, 100], rare: [92, 99],
      sentinels: { easy: ['999'], hard: ['-1'] },
      outliers: { easy: ['140'], hard: ['101'] },
    },
  ],
  generate(rng, n) {
    const start = randomDate(rng, '2025-01-01', '2025-11-30');
    return Array.from({ length: n }, (_, i) => [
      `R-${String(i + 1).padStart(2, '0')}`,
      rng.pick(this.columns[1].values),
      addDays(start, i),
      rng.float(12, 28, 1),
      String(rng.int(25, 80)),
    ]);
  },
};

export const DOMAINS = { employees, orders, readings };

export function columnIndex(domain, name) {
  return domain.columns.findIndex((c) => c.name === name);
}
