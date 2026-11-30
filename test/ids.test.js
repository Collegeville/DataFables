'use strict';
// Permanent puzzle IDs, in the form every Fables game uses, unique across daily tables and Unlimited.
const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const { currentId, dayId, retiredUnlimitedId, tableId, unlimitedId, unlimitedSerial, withIds } = require('../gen/ids.js');
const { loadBank } = require('../tools/build-bank.js');

describe('puzzle IDs', () => {
  it('read like every Fables game\'s', () => {
    assert.equal(dayId(47), 'df-d-0047');
    assert.deepEqual(['find', 'audit', 'rule'].map((s) => tableId(47, s)), ['df-d-0047a', 'df-d-0047b', 'df-d-0047c']);
    assert.equal(unlimitedId(312), 'df-u-312');
    assert.equal(unlimitedSerial('df-u-312'), 312);
    assert.equal(unlimitedSerial('df-d-0047'), null);
  });

  it('old IDs from shared links map to today\'s', () => {
    assert.equal(currentId('df-47'), 'df-d-0047');
    assert.equal(currentId('df-7b'), 'df-d-0007b');
    assert.equal(currentId('df-d-0007b'), 'df-d-0007b');
    assert.equal(currentId('df-u-312'), 'df-u-312');
  });

  it('the retired Unlimited pool\'s IDs never meet the new ones', () => {
    assert.notEqual(retiredUnlimitedId(312), unlimitedId(312));
  });

  it('are unique across the whole bank, and match each day\'s serial', () => {
    const ids = new Set();
    for (const day of loadBank().daily) {
      assert.equal(day.id, dayId(day.serial));
      for (const id of [day.id, ...day.parts.map((p) => p.id)]) {
        assert.ok(!ids.has(id), id);
        ids.add(id);
      }
    }
  });

  it('withIds adds nothing but the IDs', () => {
    const bare = { kind: 'set', number: 21, tables: [{ slot: 'find', x: 1 }, { slot: 'audit' }] };
    assert.deepEqual(withIds(bare), { id: 'df-d-0021', ...bare, tables: [{ id: 'df-d-0021a', slot: 'find', x: 1 }, { id: 'df-d-0021b', slot: 'audit' }] });
  });
});
