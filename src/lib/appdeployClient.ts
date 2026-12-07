const STORAGE_KEY = 'moneyflow_local_db_v1';

const defaultSnapshot = () => ({
  user: {
    userId: 'local-user',
    name: 'MoneyFlow User',
    email: 'personal@moneyflow.local',
    currency: 'BDT',
  },
  transactions: [],
  accounts: [
    { id: 'acc-cash', name: 'Cash', kind: 'Cash', openingBalance: 0, currency: 'BDT', archived: false },
    { id: 'acc-bkash', name: 'bKash', kind: 'Mobile Wallet', openingBalance: 0, currency: 'BDT', archived: false },
    { id: 'acc-bank', name: 'Bank Account', kind: 'Bank Account', openingBalance: 0, currency: 'BDT', archived: false },
  ],
  people: [],
  meta: {
    categories: ['Food', 'Transport', 'Bills', 'Education', 'Health', 'Shopping', 'Entertainment', 'Other'],
    subcategories: [],
    purposes: ['Daily needs', 'Diet', 'Education', 'Travel', 'Family', 'Work', 'Gift', 'Other'],
    reasons: [],
    tags: [],
    paymentMethods: ['Cash', 'Card', 'Bank', 'bKash', 'Nagad'],
    theme: { mode: 'light', colors: ['#2563eb', '#14b8a6', '#f4f6f8'] },
  },
  budgets: [],
  recurring: [],
  reminders: [],
  goals: [],
  audit: [],
});

function readDb() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const init = defaultSnapshot();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(init));
      return init;
    }
    const parsed = JSON.parse(raw);
    return {
      ...defaultSnapshot(),
      ...parsed,
      meta: { ...defaultSnapshot().meta, ...(parsed.meta || {}) },
    };
  } catch {
    return defaultSnapshot();
  }
}

function writeDb(data: any) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function makeId(prefix = 'id') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function parseNaturalLanguageEntry(text: string) {
  const clean = text.trim();
  const lower = clean.toLowerCase();
  const amountMatch = clean.match(/(\d+(?:\.\d+)?)/);
  const amount = amountMatch ? Number(amountMatch[1]) : 0;

  let type = 'EXPENSE';
  if (/(received|income|salary|earned|got paid|bonus|পেয়েছি|আয়|বেতন)/.test(lower)) {
    type = 'INCOME';
  } else if (/(lent|lend|loaned|ধার দিয়েছি)/.test(lower)) {
    type = 'LENDING';
  } else if (/(borrowed|borrow|ধার নিয়েছি)/.test(lower)) {
    type = 'BORROWING';
  } else if (/(repaid|repayment|ফেরত)/.test(lower)) {
    type = 'REPAYMENT_RECEIVED';
  } else if (/(added|deposit|top-up|জমা)/.test(lower)) {
    type = 'MONEY_ADDED';
  }

  let category = 'Other';
  if (/(food|banana|lunch|dinner|breakfast|coffee|tea|snack|meal|rice|খাবার|নাস্তা)/.test(lower)) category = 'Food';
  else if (/(bus|uber|pathao|rickshaw|transport|fuel|fare|গাড়ি|ভাড়া)/.test(lower)) category = 'Transport';
  else if (/(bill|internet|wifi|electricity|rent|recharge|বিল)/.test(lower)) category = 'Bills';
  else if (/(book|course|tuition|university|education|বই|পড়া)/.test(lower)) category = 'Education';
  else if (/(medicine|doctor|hospital|health|pharmacy|ওষুধ)/.test(lower)) category = 'Health';
  else if (/(shirt|shoe|shopping|clothes|market|কেনাকাটা)/.test(lower)) category = 'Shopping';

  const now = new Date();
  return {
    type,
    amount,
    item: clean.slice(0, 80),
    date: now.toISOString().slice(0, 10),
    time: now.toTimeString().slice(0, 5),
    category,
    purpose: '',
    reason: '',
  };
}

export const api = {
  async get(path: string) {
    const db = readDb();
    if (path === '/api/bootstrap') {
      return {
        data: {
          ...db,
          transactions: (db.transactions || []).filter((t: any) => t.status !== 'reversed'),
        },
      };
    }
    if (path === '/api/health') {
      return { data: { ok: true } };
    }
    return { data: {} };
  },

  async post(path: string, body: any = {}) {
    const db = readDb();
    const nowIso = new Date().toISOString();

    if (path === '/api/transactions') {
      const id = makeId('tx');
      const tx = {
        ...body,
        id,
        status: 'active',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.transactions.push(tx);
      writeDb(db);
      return { data: { transaction: tx } };
    }

    const reverseMatch = path.match(/^\/api\/transactions\/([^/]+)\/reverse$/);
    if (reverseMatch) {
      const id = reverseMatch[1];
      const existing = db.transactions.find((t: any) => t.id === id);
      if (!existing) throw new Error('Transaction not found');
      const reversed = {
        ...existing,
        status: 'reversed',
        reversalReason: 'User requested removal',
        updatedAt: nowIso,
      };
      db.transactions = db.transactions.map((t: any) => (t.id === id ? reversed : t));
      db.audit = db.audit || [];
      db.audit.push({
        id: makeId('audit'),
        entityType: 'transaction',
        entityId: id,
        action: 'reversed',
        at: nowIso,
        before: existing,
        after: reversed,
      });
      writeDb(db);
      return { data: { ok: true, reversed: true } };
    }

    if (path === '/api/people') {
      const id = makeId('person');
      db.people.push({ ...body, id, createdAt: nowIso });
      writeDb(db);
      return { data: { id } };
    }

    if (path === '/api/accounts') {
      const id = makeId('acc');
      db.accounts.push({
        ...body,
        id,
        openingBalance: Number(body.openingBalance || 0),
        currency: body.currency || db.user.currency || 'BDT',
        archived: false,
        createdAt: nowIso,
      });
      writeDb(db);
      return { data: { id } };
    }

    if (path === '/api/budgets') {
      const id = makeId('budget');
      db.budgets.push({ ...body, id, amount: Number(body.amount || 0), createdAt: nowIso });
      writeDb(db);
      return { data: { id } };
    }

    if (path === '/api/recurring') {
      const id = makeId('rec');
      db.recurring.push({ ...body, id, status: 'active', createdAt: nowIso });
      writeDb(db);
      return { data: { id } };
    }

    if (path === '/api/reminder') {
      const id = makeId('rem');
      db.reminders.push({ ...body, id, status: 'active', createdAt: nowIso });
      writeDb(db);
      return { data: { id } };
    }

    if (path === '/api/settings/theme') {
      db.meta.theme = {
        mode: body.mode || 'light',
        colors: Array.isArray(body.colors) ? body.colors : ['#2563eb', '#14b8a6', '#f4f6f8'],
      };
      writeDb(db);
      return { data: { ok: true } };
    }

    if (path === '/api/ai/extract') {
      return { data: parseNaturalLanguageEntry(String(body.text || '')) };
    }

    if (path === '/api/subscriptions' || path === '/api/subscriptions/remove') {
      return { data: { ok: true } };
    }

    return { data: { ok: true } };
  },

  async put(path: string, body: any = {}) {
    const db = readDb();
    const nowIso = new Date().toISOString();
    const txMatch = path.match(/^\/api\/transactions\/([^/]+)$/);
    if (txMatch) {
      const id = txMatch[1];
      const existing = db.transactions.find((t: any) => t.id === id);
      if (!existing) throw new Error('Transaction not found');
      const updated = {
        ...existing,
        ...body,
        id,
        updatedAt: nowIso,
      };
      db.transactions = db.transactions.map((t: any) => (t.id === id ? updated : t));
      db.audit = db.audit || [];
      db.audit.push({
        id: makeId('audit'),
        entityType: 'transaction',
        entityId: id,
        action: 'edited',
        at: nowIso,
        before: existing,
        after: updated,
      });
      writeDb(db);
      return { data: { transaction: updated } };
    }
    return { data: { ok: true } };
  },
};

export const auth = {
  async getUser() {
    return readDb().user;
  },
  async signIn(_options?: { scope?: string }) {
    const db = readDb();
    writeDb(db);
    return { user: db.user };
  },
};

export const ws = {
  connect() {
    return {
      connectionId: 'local-browser-session',
      ready: Promise.resolve(),
      onMessage(_cb: (msg: any) => void) {
        return () => {};
      },
      disconnect() {},
    };
  },
};
