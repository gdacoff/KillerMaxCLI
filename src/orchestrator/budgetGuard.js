export class BudgetExceededError extends Error {
  constructor({ maxUsd, spentUsd, maxTokens, spentTokens, message }) {
    const detail = message || `Budget exceeded: spent $${spentUsd.toFixed(4)} / $${maxUsd.toFixed(4)}, tokens ${spentTokens} / ${maxTokens}`;
    super(detail);
    this.name = 'BudgetExceededError';
    this.maxUsd = maxUsd;
    this.spentUsd = spentUsd;
    this.maxTokens = maxTokens;
    this.spentTokens = spentTokens;
  }
}

export class BudgetGuard {
  constructor({
    maxUsd = 0.10,
    maxTokens = 50000,
    enforceBudget = true,
    softLimitRatio = 0.85,
    onSoftLimit = null,
  } = {}) {
    this.maxUsd = typeof maxUsd === 'number' && maxUsd >= 0 ? maxUsd : 0.10;
    this.maxTokens = typeof maxTokens === 'number' && maxTokens >= 0 ? maxTokens : 50000;
    this.enforceBudget = typeof enforceBudget === 'boolean' ? enforceBudget : true;
    this.softLimitRatio = typeof softLimitRatio === 'number' && softLimitRatio > 0 && softLimitRatio < 1 ? softLimitRatio : 0.85;
    this.onSoftLimit = typeof onSoftLimit === 'function' ? onSoftLimit : null;

    this.spentUsd = 0;
    this.spentTokens = 0;
    this.softLimitTriggered = false;
    this.spendHistory = [];
  }

  getSpent() {
    return {
      usd: Number(this.spentUsd.toFixed(6)),
      tokens: this.spentTokens,
      historyCount: this.spendHistory.length,
      softLimitReached: this.isSoftLimitReached(),
    };
  }

  getLimits() {
    return {
      maxUsd: this.maxUsd,
      maxTokens: this.maxTokens,
      enforceBudget: this.enforceBudget,
      softLimitRatio: this.softLimitRatio,
    };
  }

  setLimits({ maxUsd, maxTokens, enforceBudget, softLimitRatio } = {}) {
    if (typeof maxUsd === 'number' && maxUsd >= 0) this.maxUsd = maxUsd;
    if (typeof maxTokens === 'number' && maxTokens >= 0) this.maxTokens = maxTokens;
    if (typeof enforceBudget === 'boolean') this.enforceBudget = enforceBudget;
    if (typeof softLimitRatio === 'number' && softLimitRatio > 0 && softLimitRatio < 1) {
      this.softLimitRatio = softLimitRatio;
    }
    return this.getLimits();
  }

  isSoftLimitReached() {
    if (!this.enforceBudget) return false;
    const usdSoft = this.maxUsd * this.softLimitRatio;
    const tokenSoft = this.maxTokens * this.softLimitRatio;
    return this.spentUsd >= usdSoft || this.spentTokens >= tokenSoft;
  }

  shouldWrapUp() {
    return this.isSoftLimitReached();
  }

  getWrapUpNotice() {
    return (
      `\n\x1b[33m⚠ [Budget Soft Stop]: Израсходовано ${Math.round(this.softLimitRatio * 100)}% бюджета ($${this.spentUsd.toFixed(4)}/$${this.maxUsd.toFixed(4)}). ` +
      `Завершайте редактирование текущего файла без начала новых модулей, проверьте синтаксис и финализируйте работу.\x1b[0m\n`
    );
  }

  recordSpend({ usd = 0, tokens = 0, tool = 'unknown' } = {}) {
    const addUsd = typeof usd === 'number' && usd > 0 ? usd : 0;
    const addTokens = typeof tokens === 'number' && tokens > 0 ? Math.round(tokens) : 0;

    this.spentUsd += addUsd;
    this.spentTokens += addTokens;

    this.spendHistory.push({
      tool,
      usd: addUsd,
      tokens: addTokens,
      timestamp: Date.now(),
    });

    if (this.enforceBudget && this.isSoftLimitReached() && !this.softLimitTriggered) {
      this.softLimitTriggered = true;
      if (this.onSoftLimit) {
        try {
          this.onSoftLimit({
            spentUsd: this.spentUsd,
            maxUsd: this.maxUsd,
            spentTokens: this.spentTokens,
            maxTokens: this.maxTokens,
            notice: this.getWrapUpNotice(),
          });
        } catch {}
      }
    }

    if (this.enforceBudget && this.isExceeded()) {
      throw new BudgetExceededError({
        maxUsd: this.maxUsd,
        spentUsd: this.spentUsd,
        maxTokens: this.maxTokens,
        spentTokens: this.spentTokens,
      });
    }

    return this.getSpent();
  }

  checkLimit({ addUsd = 0, addTokens = 0 } = {}) {
    if (!this.enforceBudget) return true;

    const projectedUsd = this.spentUsd + (typeof addUsd === 'number' ? addUsd : 0);
    const projectedTokens = this.spentTokens + (typeof addTokens === 'number' ? addTokens : 0);

    if (projectedUsd > this.maxUsd || projectedTokens > this.maxTokens) {
      throw new BudgetExceededError({
        maxUsd: this.maxUsd,
        spentUsd: projectedUsd,
        maxTokens: this.maxTokens,
        spentTokens: projectedTokens,
      });
    }

    return true;
  }

  isExceeded() {
    if (!this.enforceBudget) return false;
    return this.spentUsd > this.maxUsd || this.spentTokens > this.maxTokens;
  }

  reset() {
    this.spentUsd = 0;
    this.spentTokens = 0;
    this.softLimitTriggered = false;
    this.spendHistory = [];
    return this.getSpent();
  }
}

export default BudgetGuard;
