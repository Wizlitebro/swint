import assert from 'node:assert/strict';
import test from 'node:test';
import { expectedNigeriaSettlementDate } from './settlementDate.js';

const noHolidays = async () => new Set();

test('estimates the next business day after a Monday payment', async () => {
  assert.equal(await expectedNigeriaSettlementDate('2026-03-16T11:00:00Z', noHolidays), '2026-03-17');
});

test('moves a Friday payment to Monday', async () => {
  assert.equal(await expectedNigeriaSettlementDate('2026-03-20T11:00:00Z', noHolidays), '2026-03-23');
});

test('moves Saturday and Sunday payments to Monday', async () => {
  assert.equal(await expectedNigeriaSettlementDate('2026-03-21T11:00:00Z', noHolidays), '2026-03-23');
  assert.equal(await expectedNigeriaSettlementDate('2026-03-22T11:00:00Z', noHolidays), '2026-03-23');
});

test('skips a public holiday after the weekend', async () => {
  const holidays = async (year) => new Set(year === 2026 ? ['2026-03-23'] : []);
  assert.equal(await expectedNigeriaSettlementDate('2026-03-20T11:00:00Z', holidays), '2026-03-24');
});

test('uses the Nigeria local payment date and rolls across year boundaries', async () => {
  assert.equal(await expectedNigeriaSettlementDate('2026-12-30T23:30:00Z', noHolidays), '2027-01-01');
});
