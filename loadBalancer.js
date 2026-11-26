/**
 * QuackPool PRO - Load Balancer Engine
 * Manages Gemini Web Sessions with Round-Robin, Least-Used, Random dispatching,
 * real-time failover, and cooldown recovery.
 */

const fs = require('fs');
const path = require('path');
const EventEmitter = require('events');
const geminiClient = require('./geminiClient');

class LoadBalancer extends EventEmitter {
  constructor(configPath = path.join(__dirname, 'accounts.json')) {
    super();
    this.configPath = configPath;
    this.accounts = [];
    this.mode = 'round-robin'; // 'round-robin' | 'least-used' | 'random'
    this.rrIndex = 0;
    this.cooldownDurationMs = 60000; // 60 seconds
    this.cooldownTimers = new Map();

    this.loadAccounts();
  }

  loadAccounts() {
    try {
      if (fs.existsSync(this.configPath)) {
        const raw = fs.readFileSync(this.configPath, 'utf-8');
        const parsed = JSON.parse(raw);
        this.accounts = parsed.map(acc => ({
          id: acc.id,
          email: acc.email || 'user@gmail.com',
          type: acc.type || 'WEB',
          status: 'ready', // start as ready on load
          requestCount: acc.requestCount || 0,
          errorCount: 0,
          lastUsed: 0,
          cooldownUntil: 0,
          latency: 0,
          cookies: acc.cookies || {}
        }));
      } else {
        this.accounts = [];
      }
    } catch (err) {
      console.error('[LoadBalancer] Error loading accounts.json:', err.message);
      this.accounts = [];
    }
  }

  saveAccounts() {
    try {
      const serializable = this.accounts.map(acc => ({
        id: acc.id,
        email: acc.email,
        type: acc.type,
        status: acc.status,
        requestCount: acc.requestCount,
        cookies: acc.cookies
      }));
      fs.writeFileSync(this.configPath, JSON.stringify(serializable, null, 2), 'utf-8');
    } catch (err) {
      console.error('[LoadBalancer] Error saving accounts.json:', err.message);
    }
  }

  setMode(newMode) {
    const valid = ['round-robin', 'least-used', 'random'];
    if (!valid.includes(newMode)) {
      throw new Error(`Invalid mode: ${newMode}. Must be one of: ${valid.join(', ')}`);
    }
    this.mode = newMode;
    this.emit('mode_changed', { mode: this.mode });
    return this.mode;
  }

  getMode() {
    return this.mode;
  }

  getAccounts() {
    // Return sanitized view (protecting full cookie secrets for UI display)
    return this.accounts.map(acc => ({
      id: acc.id,
      email: acc.email,
      type: acc.type,
      status: acc.status,
      requestCount: acc.requestCount,
      errorCount: acc.errorCount,
      latency: acc.latency,
      cooldownUntil: acc.cooldownUntil,
      hasCookies: Boolean(acc.cookies && acc.cookies['__Secure-1PSID'])
    }));
  }

  getStats() {
    const total = this.accounts.length;
    const ready = this.accounts.filter(a => a.status === 'ready').length;
    const working = this.accounts.filter(a => a.status === 'working').length;
    const cooldown = this.accounts.filter(a => a.status === 'cooldown').length;
    const error = this.accounts.filter(a => a.status === 'error').length;
    const totalRequests = this.accounts.reduce((sum, a) => sum + a.requestCount, 0);

    return {
      total,
      ready,
      working,
      cooldown,
      error,
      totalRequests,
      mode: this.mode
    };
  }

  addAccount(accData) {
    const id = accData.id || `acc_${String(this.accounts.length + 1).padStart(2, '0')}`;
    const newAcc = {
      id,
      email: accData.email || `${id}@gmail.com`,
      type: accData.type || 'WEB',
      status: 'ready',
      requestCount: 0,
      errorCount: 0,
      lastUsed: 0,
      cooldownUntil: 0,
      latency: 0,
      cookies: accData.cookies || {
        '__Secure-1PSID': accData.__Secure_1PSID || '',
        '__Secure-1PSIDTS': accData.__Secure_1PSIDTS || ''
      }
    };
    this.accounts.push(newAcc);
    this.saveAccounts();
    this.emit('account_updated', { account: newAcc, stats: this.getStats() });
    return newAcc;
  }

  updateAccountCookies(id, cookies) {
    const acc = this.accounts.find(a => a.id === id);
    if (!acc) throw new Error(`Account ${id} not found`);
    acc.cookies = { ...acc.cookies, ...cookies };
    acc.status = 'ready';
    acc.errorCount = 0;
    this.saveAccounts();
    this.emit('account_updated', { account: acc, stats: this.getStats() });
    return acc;
  }

  deleteAccount(id) {
    const idx = this.accounts.findIndex(a => a.id === id);
    if (idx === -1) throw new Error(`Account ${id} not found`);
    this.accounts.splice(idx, 1);
    this.saveAccounts();
    this.emit('account_deleted', { id, stats: this.getStats() });
    return true;
  }

  resetAccountStatus(id) {
    const acc = this.accounts.find(a => a.id === id);
    if (acc) {
      if (this.cooldownTimers.has(id)) {
        clearTimeout(this.cooldownTimers.get(id));
        this.cooldownTimers.delete(id);
      }
      acc.status = 'ready';
      acc.cooldownUntil = 0;
      this.emit('account_updated', { account: acc, stats: this.getStats() });
    }
  }

  selectAccount(excludeIds = new Set()) {
    // Check if any cooldowns have expired
    const now = Date.now();
    for (const acc of this.accounts) {
      if (acc.status === 'cooldown' && acc.cooldownUntil > 0 && now >= acc.cooldownUntil) {
        acc.status = 'ready';
        acc.cooldownUntil = 0;
        this.emit('account_updated', { account: acc, stats: this.getStats() });
      }
    }

    // Filter available candidates
    const candidates = this.accounts.filter(a => a.status === 'ready' && !excludeIds.has(a.id));
    if (candidates.length === 0) {
      return null;
    }

    if (this.mode === 'round-robin') {
      // Find candidate following circular order
      const startIdx = this.rrIndex % this.accounts.length;
      for (let i = 0; i < this.accounts.length; i++) {
        const idx = (startIdx + i) % this.accounts.length;
        const candidate = this.accounts[idx];
        if (candidate.status === 'ready' && !excludeIds.has(candidate.id)) {
          this.rrIndex = (idx + 1) % this.accounts.length;
          return candidate;
        }
      }
      return candidates[0];
    } else if (this.mode === 'least-used') {
      // Sort ascending by requestCount, then lastUsed
      const sorted = [...candidates].sort((a, b) => {
        if (a.requestCount !== b.requestCount) {
          return a.requestCount - b.requestCount;
        }
        return a.lastUsed - b.lastUsed;
      });
      return sorted[0];
    } else if (this.mode === 'random') {
      const idx = Math.floor(Math.random() * candidates.length);
      return candidates[idx];
    }

    return candidates[0];
  }

  handleCooldown(account, reason = 'Rate limit (429)') {
    account.status = 'cooldown';
    account.cooldownUntil = Date.now() + this.cooldownDurationMs;
    account.errorCount++;

    if (this.cooldownTimers.has(account.id)) {
      clearTimeout(this.cooldownTimers.get(account.id));
    }

    const timer = setTimeout(() => {
      account.status = 'ready';
      account.cooldownUntil = 0;
      this.cooldownTimers.delete(account.id);
      this.emit('account_updated', { account, stats: this.getStats() });
    }, this.cooldownDurationMs);

    this.cooldownTimers.set(account.id, timer);
    this.emit('account_updated', { account, stats: this.getStats(), reason });
  }

  handleAuthError(account, reason = 'Auth expired') {
    account.status = 'error';
    account.errorCount++;
    this.emit('account_updated', { account, stats: this.getStats(), reason });
  }

  async executeRequest(prompt, options = {}) {
    if (this.accounts.length === 0) {
      throw new Error('No Gemini Web accounts in pool. Please add an account with session cookies in Accounts manager.');
    }

    const triedIds = new Set();
    const maxAttempts = Math.max(1, this.accounts.length);
    const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const account = this.selectAccount(triedIds);

      if (!account) {
        // If all accounts are in cooldown or working, check if any will be available soon
        const cooldownAccounts = this.accounts.filter(a => a.status === 'cooldown');
        if (cooldownAccounts.length > 0) {
          throw new Error('All accounts are currently in cooldown due to Rate Limits. Please try again shortly.');
        }
        throw new Error('No available ready Gemini Web accounts found in pool.');
      }

      triedIds.add(account.id);
      account.status = 'working';
      account.lastUsed = Date.now();
      const startTime = Date.now();

      this.emit('request_dispatched', {
        requestId,
        accountId: account.id,
        mode: this.mode,
        promptPreview: prompt.slice(0, 100),
        attempt
      });
      this.emit('account_updated', { account, stats: this.getStats() });

      try {
        const result = await geminiClient.sendMessage(account, prompt, options);
        const duration = Date.now() - startTime;

        account.status = 'ready';
        account.requestCount++;
        account.latency = duration;

        this.emit('request_completed', {
          requestId,
          accountId: account.id,
          latency: duration,
          requestCount: account.requestCount
        });
        this.emit('account_updated', { account, stats: this.getStats() });

        return {
          text: result,
          accountId: account.id,
          latency: duration
        };
      } catch (err) {
        const isRateLimit = err.status === 429 || err.code === 'RATE_LIMIT';
        const isAuthExpired = err.status === 401 || err.code === 'AUTH_EXPIRED';

        if (isRateLimit) {
          console.warn(`[LoadBalancer] Rate limit on ${account.id}. Initiating cooldown & failover...`);
          this.handleCooldown(account, 'Rate limit (429)');
        } else if (isAuthExpired) {
          console.warn(`[LoadBalancer] Auth error on ${account.id}. Marking error & failover...`);
          this.handleAuthError(account, 'Session expired / Invalid cookie');
        } else {
          account.status = 'ready'; // revert so it doesn't get stuck
          account.errorCount++;
          this.emit('account_updated', { account, stats: this.getStats() });
        }

        this.emit('request_failover', {
          requestId,
          failedAccountId: account.id,
          reason: err.message,
          attempt
        });

        // If this was the last attempt, rethrow error
        if (attempt === maxAttempts || triedIds.size >= this.accounts.length) {
          throw new Error(`Load balancer failover exhausted. Last error: ${err.message}`);
        }
      }
    }

    throw new Error('Load balancing failed: Maximum retry attempts reached.');
  }
}

module.exports = LoadBalancer;
