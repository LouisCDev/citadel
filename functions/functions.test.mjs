import test from 'node:test';
import assert from 'node:assert/strict';
import { assess } from './backup-check.mjs';
import { format } from './notify.mjs';

test('a ticket becomes a readable email', () => {
  const mail = format({ id: 7, title: 'Database down', author: 'admin', priority: 'critical' });
  assert.equal(mail.Subject, 'Citadel critical ticket #7');
  assert.match(mail.Message, /Database down/);
});

test('missing or old backups are failures', () => {
  const now = Date.parse('2027-01-02T00:00:00Z');
  const snap = (hours, Status = 'available') => ({ Status, SnapshotCreateTime: new Date(now - hours * 3_600_000) });
  assert.equal(assess([snap(10)], now).ok, true);
  assert.equal(assess([snap(30)], now).ok, false);
  assert.equal(assess([snap(1, 'creating')], now).ok, false);
  assert.equal(assess([], now).ok, false);
});
