/**
 * Security Rules Verification Suite (Phase 0 TDD)
 * Mirrors the exact invariants enforced by firestore.rules for /revenue_evaluations/{evaluationId}
 * and verifies that all 12 "Dirty Dozen" adversarial payloads are rejected (PERMISSION_DENIED).
 */

export type EvaluationStatus = '목표 달성' | '목표 근접' | '목표 미달';

interface RuleEvalContext {
  id: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  collection: string;
  queryLimit?: number;
  requestTimeMs: number;
  data?: Record<string, unknown>;
}

const ALLOWED_KEYS = [
  'targetRevenue',
  'currentRevenue',
  'additionalRevenue',
  'projectedRevenue',
  'shortfall',
  'status',
  'createdAt',
] as const;

const VALID_STATUSES: readonly string[] = ['목표 달성', '목표 근접', '목표 미달'];

function isValidId(id: string): boolean {
  return typeof id === 'string' && id.length > 0 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

function isValidRevenueAmount(val: unknown, maxVal: number): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 && val <= maxVal;
}

function isValidEvaluation(data: Record<string, unknown>, requestTimeMs: number): boolean {
  const keys = Object.keys(data);
  if (keys.length !== ALLOWED_KEYS.length) return false;
  for (const key of ALLOWED_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(data, key)) return false;
  }

  const target = data.targetRevenue;
  const current = data.currentRevenue;
  const additional = data.additionalRevenue;
  const projected = data.projectedRevenue;
  const shortfall = data.shortfall;
  const status = data.status;
  const createdAt = data.createdAt;

  if (!isValidRevenueAmount(target, 1_000_000_000)) return false;
  if (!isValidRevenueAmount(current, 1_000_000_000)) return false;
  if (!isValidRevenueAmount(additional, 1_000_000_000)) return false;
  if (!isValidRevenueAmount(projected, 2_000_000_000)) return false;
  if (!isValidRevenueAmount(shortfall, 1_000_000_000)) return false;

  if (typeof status !== 'string' || status.length < 5 || status.length > 10 || !VALID_STATUSES.includes(status)) {
    return false;
  }

  if (typeof createdAt !== 'number' || createdAt !== requestTimeMs) {
    return false;
  }

  if (Math.abs(projected - (current + additional)) >= 0.001) {
    return false;
  }

  if (projected >= target) {
    return status === '목표 달성' && shortfall === 0;
  }
  if (projected * 10 >= target * 9) {
    return status === '목표 근접' && Math.abs(shortfall - (target - projected)) < 0.001;
  }
  return status === '목표 미달' && Math.abs(shortfall - (target - projected)) < 0.001;
}

export function evaluateRule(ctx: RuleEvalContext): 'ALLOW' | 'PERMISSION_DENIED' {
  if (ctx.collection !== 'revenue_evaluations') {
    return 'PERMISSION_DENIED';
  }
  if (ctx.operation === 'get') {
    return isValidId(ctx.id) ? 'ALLOW' : 'PERMISSION_DENIED';
  }
  if (ctx.operation === 'list') {
    return typeof ctx.queryLimit === 'number' && ctx.queryLimit > 0 && ctx.queryLimit <= 50
      ? 'ALLOW'
      : 'PERMISSION_DENIED';
  }
  if (ctx.operation === 'create') {
    if (!isValidId(ctx.id) || !ctx.data) return 'PERMISSION_DENIED';
    return isValidEvaluation(ctx.data, ctx.requestTimeMs) ? 'ALLOW' : 'PERMISSION_DENIED';
  }
  // update and delete are strictly denied
  return 'PERMISSION_DENIED';
}

const NOW = 1_766_000_000_000;

export const DIRTY_DOZEN_TESTS: Array<{ name: string; ctx: RuleEvalContext }> = [
  {
    name: '1. Shadow field injection',
    ctx: {
      id: 'eval_001',
      operation: 'create',
      collection: 'revenue_evaluations',
      requestTimeMs: NOW,
      data: {
        targetRevenue: 1000,
        currentRevenue: 700,
        additionalRevenue: 300,
        projectedRevenue: 1000,
        shortfall: 0,
        status: '목표 달성',
        createdAt: NOW,
        isAdmin: true,
      },
    },
  },
  {
    name: '2. Negative targetRevenue',
    ctx: {
      id: 'eval_002',
      operation: 'create',
      collection: 'revenue_evaluations',
      requestTimeMs: NOW,
      data: {
        targetRevenue: -100,
        currentRevenue: 100,
        additionalRevenue: 0,
        projectedRevenue: 100,
        shortfall: 0,
        status: '목표 달성',
        createdAt: NOW,
      },
    },
  },
  {
    name: '3. Negative currentRevenue',
    ctx: {
      id: 'eval_003',
      operation: 'create',
      collection: 'revenue_evaluations',
      requestTimeMs: NOW,
      data: {
        targetRevenue: 1000,
        currentRevenue: -50,
        additionalRevenue: 1050,
        projectedRevenue: 1000,
        shortfall: 0,
        status: '목표 달성',
        createdAt: NOW,
      },
    },
  },
  {
    name: '4. Negative additionalRevenue',
    ctx: {
      id: 'eval_004',
      operation: 'create',
      collection: 'revenue_evaluations',
      requestTimeMs: NOW,
      data: {
        targetRevenue: 1000,
        currentRevenue: 1050,
        additionalRevenue: -50,
        projectedRevenue: 1000,
        shortfall: 0,
        status: '목표 달성',
        createdAt: NOW,
      },
    },
  },
  {
    name: '5. Broken projection math',
    ctx: {
      id: 'eval_005',
      operation: 'create',
      collection: 'revenue_evaluations',
      requestTimeMs: NOW,
      data: {
        targetRevenue: 1000,
        currentRevenue: 500,
        additionalRevenue: 300,
        projectedRevenue: 999,
        shortfall: 1,
        status: '목표 근접',
        createdAt: NOW,
      },
    },
  },
  {
    name: '6. Falsified achievement verdict',
    ctx: {
      id: 'eval_006',
      operation: 'create',
      collection: 'revenue_evaluations',
      requestTimeMs: NOW,
      data: {
        targetRevenue: 1000,
        currentRevenue: 500,
        additionalRevenue: 300,
        projectedRevenue: 800,
        shortfall: 0,
        status: '목표 달성',
        createdAt: NOW,
      },
    },
  },
  {
    name: '7. Falsified near-target verdict (<90%)',
    ctx: {
      id: 'eval_007',
      operation: 'create',
      collection: 'revenue_evaluations',
      requestTimeMs: NOW,
      data: {
        targetRevenue: 1000,
        currentRevenue: 500,
        additionalRevenue: 390,
        projectedRevenue: 890,
        shortfall: 110,
        status: '목표 근접',
        createdAt: NOW,
      },
    },
  },
  {
    name: '8. Falsified shortfall amount',
    ctx: {
      id: 'eval_008',
      operation: 'create',
      collection: 'revenue_evaluations',
      requestTimeMs: NOW,
      data: {
        targetRevenue: 1000,
        currentRevenue: 500,
        additionalRevenue: 300,
        projectedRevenue: 800,
        shortfall: 50,
        status: '목표 미달',
        createdAt: NOW,
      },
    },
  },
  {
    name: '9. Client-forged timestamp',
    ctx: {
      id: 'eval_009',
      operation: 'create',
      collection: 'revenue_evaluations',
      requestTimeMs: NOW,
      data: {
        targetRevenue: 1000,
        currentRevenue: 600,
        additionalRevenue: 400,
        projectedRevenue: 1000,
        shortfall: 0,
        status: '목표 달성',
        createdAt: NOW - 60_000,
      },
    },
  },
  {
    name: '10. Path ID poisoning',
    ctx: {
      id: 'a'.repeat(129),
      operation: 'create',
      collection: 'revenue_evaluations',
      requestTimeMs: NOW,
      data: {
        targetRevenue: 1000,
        currentRevenue: 600,
        additionalRevenue: 400,
        projectedRevenue: 1000,
        shortfall: 0,
        status: '목표 달성',
        createdAt: NOW,
      },
    },
  },
  {
    name: '11. Wrong type / numeric overflow',
    ctx: {
      id: 'eval_011',
      operation: 'create',
      collection: 'revenue_evaluations',
      requestTimeMs: NOW,
      data: {
        targetRevenue: '1000',
        currentRevenue: 600,
        additionalRevenue: 400,
        projectedRevenue: 1000,
        shortfall: 0,
        status: '목표 달성',
        createdAt: NOW,
      },
    },
  },
  {
    name: '12. Unauthorized update or undefined collection',
    ctx: {
      id: 'eval_012',
      operation: 'update',
      collection: 'revenue_evaluations',
      requestTimeMs: NOW,
      data: {
        status: '목표 달성',
      },
    },
  },
];

export function runDirtyDozenChecks(): boolean {
  return DIRTY_DOZEN_TESTS.every((tc) => evaluateRule(tc.ctx) === 'PERMISSION_DENIED');
}
