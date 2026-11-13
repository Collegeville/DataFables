import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { reminderIcs } from '../site/core/ics.js';

const now = new Date(Date.UTC(2026, 10, 12, 23, 5, 9));

describe('calendar reminder', () => {
  const ics = reminderIcs({ url: 'https://example.org/datafables/', startDate: '2026-11-13', now });
  const lines = ics.split('\r\n');

  it('is a daily recurring event at 8:00 local time', () => {
    assert.ok(lines.includes('DTSTART:20261113T080000'));
    assert.ok(lines.includes('DTEND:20261113T081000'));
    assert.ok(lines.includes('RRULE:FREQ=DAILY'));
    assert.ok(lines.includes('DTSTAMP:20261112T230509Z'));
  });

  it('carries the link', () => {
    assert.ok(lines.includes('URL:https://example.org/datafables/'));
    assert.ok(ics.replace(/\r\n /g, '').includes('https://example.org/datafables/'));
  });

  it('uses CRLF, balanced blocks, and folded lines', () => {
    assert.ok(ics.endsWith('\r\n'));
    assert.ok(!/[^\r]\n/.test(ics));
    for (const block of ['VCALENDAR', 'VEVENT', 'VALARM']) {
      assert.equal(lines.filter((l) => l === `BEGIN:${block}`).length, 1);
      assert.equal(lines.filter((l) => l === `END:${block}`).length, 1);
    }
    for (const line of lines) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  });

  it('escapes text and folds long URLs without losing characters', () => {
    const url = `https://example.org/${'a'.repeat(120)}/`;
    const long = reminderIcs({ url, startDate: '2026-11-13', now });
    assert.ok(long.replace(/\r\n /g, '').includes(`URL:${url}`));
    assert.ok(long.includes('Five minutes\\, one table'));
  });

  it('honors a custom time', () => {
    const noon = reminderIcs({ url: 'https://x.org/', startDate: '2026-11-13', time: '12:30', now });
    assert.ok(noon.includes('DTSTART:20261113T123000'));
    assert.ok(noon.includes('DTEND:20261113T124000'));
  });
});
