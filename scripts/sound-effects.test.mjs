import test from 'node:test';
import assert from 'node:assert/strict';
import { isPaidPaymentTransition, readSoundEffectsPreference } from '../src/soundEffects.js';

test('sound effects are off by default', () => {
  const storage = { getItem: () => null };
  assert.equal(readSoundEffectsPreference(storage), false);
});

test('only successful payment transitions trigger the ding', () => {
  assert.equal(isPaidPaymentTransition({
    eventType: 'INSERT',
    new: { status: 'success' },
  }), true);
  assert.equal(isPaidPaymentTransition({
    eventType: 'UPDATE',
    old: { status: 'pending' },
    new: { status: 'success' },
  }), true);
  assert.equal(isPaidPaymentTransition({
    eventType: 'UPDATE',
    old: { status: 'success' },
    new: { status: 'success' },
  }), false);
  assert.equal(isPaidPaymentTransition({
    eventType: 'UPDATE',
    old: { status: 'pending' },
    new: { status: 'failed' },
  }), false);
});
