import test from 'node:test';
import assert from 'node:assert/strict';
import { BudgetGuard, BudgetExceededError } from '../src/orchestrator/budgetGuard.js';

test('BudgetGuard initializes with default limits', () => {
  const guard = new BudgetGuard();
  const limits = guard.getLimits();
  assert.equal(limits.maxUsd, 0.10);
  assert.equal(limits.maxTokens, 50000);
  assert.equal(limits.enforceBudget, true);

  const spent = guard.getSpent();
  assert.equal(spent.usd, 0);
  assert.equal(spent.tokens, 0);
  assert.equal(guard.isExceeded(), false);
});

test('BudgetGuard records spend and accumulates usd and tokens', () => {
  const guard = new BudgetGuard({ maxUsd: 1.0, maxTokens: 100000 });
  guard.recordSpend({ usd: 0.05, tokens: 2000, tool: 'claude' });
  guard.recordSpend({ usd: 0.03, tokens: 1500, tool: 'deepseek' });

  const spent = guard.getSpent();
  assert.equal(spent.usd, 0.08);
  assert.equal(spent.tokens, 3500);
  assert.equal(guard.isExceeded(), false);
});

test('BudgetGuard throws BudgetExceededError when limits are breached during recordSpend', () => {
  const guard = new BudgetGuard({ maxUsd: 0.05, maxTokens: 1000, enforceBudget: true });
  assert.throws(
    () => guard.recordSpend({ usd: 0.06, tokens: 500, tool: 'agy' }),
    (err) => {
      assert.ok(err instanceof BudgetExceededError);
      assert.equal(err.name, 'BudgetExceededError');
      assert.equal(err.maxUsd, 0.05);
      assert.ok(err.spentUsd >= 0.06);
      return true;
    }
  );
  assert.equal(guard.isExceeded(), true);
});

test('BudgetGuard checkLimit validates projected spend without recording', () => {
  const guard = new BudgetGuard({ maxUsd: 0.10, maxTokens: 5000 });
  assert.equal(guard.checkLimit({ addUsd: 0.05, addTokens: 1000 }), true);

  assert.throws(
    () => guard.checkLimit({ addUsd: 0.15 }),
    BudgetExceededError
  );

  assert.throws(
    () => guard.checkLimit({ addTokens: 10000 }),
    BudgetExceededError
  );

  // Still 0 spent
  assert.equal(guard.getSpent().usd, 0);
});

test('BudgetGuard setLimits and reset work properly', () => {
  const guard = new BudgetGuard({ maxUsd: 0.10, maxTokens: 5000 });
  guard.recordSpend({ usd: 0.04, tokens: 2000 });
  assert.equal(guard.getSpent().usd, 0.04);

  guard.setLimits({ maxUsd: 0.50, maxTokens: 20000 });
  const limits = guard.getLimits();
  assert.equal(limits.maxUsd, 0.50);
  assert.equal(limits.maxTokens, 20000);

  guard.reset();
  const resetSpent = guard.getSpent();
  assert.equal(resetSpent.usd, 0);
  assert.equal(resetSpent.tokens, 0);
  assert.equal(guard.isExceeded(), false);
});

test('BudgetGuard triggers soft limit callback at 85% threshold and provides wrap-up notice', () => {
  let softLimitCalled = false;
  let receivedNotice = '';

  const guard = new BudgetGuard({
    maxUsd: 1.00,
    maxTokens: 10000,
    softLimitRatio: 0.85,
    onSoftLimit: (info) => {
      softLimitCalled = true;
      receivedNotice = info.notice;
    },
  });

  assert.equal(guard.isSoftLimitReached(), false);
  assert.equal(guard.shouldWrapUp(), false);

  // Spend 80% ($0.80) -> below 85%
  guard.recordSpend({ usd: 0.80, tokens: 5000 });
  assert.equal(guard.isSoftLimitReached(), false);
  assert.equal(softLimitCalled, false);

  // Spend another $0.06 -> total $0.86 (86% > 85%)
  guard.recordSpend({ usd: 0.06, tokens: 1000 });
  assert.equal(guard.isSoftLimitReached(), true);
  assert.equal(guard.shouldWrapUp(), true);
  assert.equal(softLimitCalled, true);
  assert.ok(receivedNotice.includes('Budget Soft Stop'));
  assert.ok(guard.getWrapUpNotice().includes('85%'));

  // Another spend should not re-trigger onSoftLimit callback
  softLimitCalled = false;
  guard.recordSpend({ usd: 0.02, tokens: 500 });
  assert.equal(softLimitCalled, false);
});
