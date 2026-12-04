import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, chooseRecipients, dueStage, NOTIFICATION_TYPES, reminderKey,
} from '../src/modules/notifications/notifications.policy';
import { notificationListQuery, notificationParams } from '../src/modules/notifications/notifications.validation';

test('dates move across months and years', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
});

test('a reminder is due from the warning day and overdue only after the due date', () => {
  const today = '2026-12-10';
  assert.equal(dueStage('2027-01-10', today, 30), null);
  assert.equal(dueStage('2027-01-09', today, 30), 'DUE');
  assert.equal(dueStage('2026-12-10', today, 30), 'DUE');
  assert.equal(dueStage('2026-12-09', today, 30), 'OVERDUE');
  assert.equal(dueStage('2026-12-12', today, 1), null);
});

test('a new due date or stage reminds again, the same one does not', () => {
  assert.equal(reminderKey('TEST_DUE', 5, '2026-12-10'), reminderKey('TEST_DUE', 5n, '2026-12-10'));
  assert.notEqual(reminderKey('TEST_DUE', 5, '2026-12-10'), reminderKey('TEST_DUE', 5, '2026-12-11'));
  assert.notEqual(reminderKey('TEST_DUE', 5, '2026-12-10'), reminderKey('TEST_OVERDUE', 5, '2026-12-10'));
  const longest = [...NOTIFICATION_TYPES].sort((a, b) => b.length - a.length)[0];
  assert.ok(longest.length <= 40 && reminderKey(longest, 9007199254740991n, '2026-12-10').length <= 120);
});

test('Super Admin gets shared notices only when nobody else can act', () => {
  const people = [{ id: 1, roleCode: 'SUPER_ADMIN' }, { id: 2, roleCode: 'LAB_MANAGER' }, { id: 3, roleCode: 'LAB_MANAGER' }];
  assert.deepEqual(chooseRecipients(people, []), [2, 3]);
  assert.deepEqual(chooseRecipients(people, [2]), [3]);
  assert.deepEqual(chooseRecipients(people, [2, 3]), [1]);
  assert.deepEqual(chooseRecipients(people, [1, 2, 3]), []);
});

test('list and read inputs are validated', () => {
  assert.equal(notificationListQuery.parse({}).unread, 'false');
  assert.equal(notificationListQuery.safeParse({ unread: 'yes' }).success, false);
  assert.equal(notificationParams.safeParse({ id: '0' }).success, false);
});
