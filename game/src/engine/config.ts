// Every number the engine uses, per difficulty. PRD values cite their row; the rest are D-24 (all "tune").
import type { ActionId, Difficulty, MinionId, MoveId, RequestClass } from '../rules/vocabulary';

const REAL_S = 30_000; // one real second in game ms (SYS-01: 1 real s = 30 game s)
const GAME_MIN = 60_000;

export interface EngineConfig {
  gameMsPerRealMs: number; // SYS-01
  pausable: boolean; // SYS-01: only Easy
  tickGameMs: number; // D-24: the engine's sub-step (100 real ms)
  directorPeriodGameMs: number; // SYS-02: every 3 real s
  breatherGameMs: { min: number; max: number }; // D-41: the seeded wait after each of Death's moves, landed or cut (replaces D-24's gaps); D-259: and before a second move beside a running one
  movesAtOnce: number; // D-259, D-260: how many of Death's moves may run at once (2 on every level); a second starts a breather after his last start
  ipResumeGameMs: number; // D-24, D-41: the wait before an IP-blocked move carries on from a fresh address
  pacing: { delayAtOpenAlerts: number; bringForwardAfterQuietGameMs: number }; // SYS-02; D-43: the delay fires at this many open alerts
  returnDelayGameMs: number; // SYS-07: 2 real min
  patchDurationGameMs: number; // DEF-13: ≈ 20 game min
  firstMoveDelayRealMs: { min: number; max: number }; // SYS-22, D-230: Death's first move waits this long (real ms) after engine.beginShift(), drawn from the shift's own seeded stream
  bandage: { breathers: number }; // SYS-23, D-231: a WAF rule or the rate limit that cut a move is evaded by its quiet variants after this many of the level's longest breathers
  flag: { cooldownRealMs: number }; // DEF-21, D-239 (tune): the least real time between two accepted flags, so spam-flagging the top talkers takes real time
  alerts: AlertThresholds; // SYS-20, D-232: the per-route detectors that open an alert (the same on every level)
  heartbeat: {
    drainPerRealMin: { openDoor: number; minion: number; plug: number; defaced: number; recover: number }; // SYS-06, per REAL minute (D-33)
    dip: Partial<Record<ActionId, number>>; // D-24: one-off costs
  };
  customers: {
    share: number; // SYS-19, D-65: the share of REC-06's shoppers each loop plays (Easy ≈ 1, Medium ≈ 2, Hard ≈ 4 access lines per real s)
    cost: Record<RequestClass, number>; // D-65: heartbeat taken at once for each customer request the player's actions fail, by what the customer was doing
    giveUpAfter: number; // D-65: a shopper who fails this many times in one loop gives up (churn); a `page` failure (an asset, the product list, reviews) annoys but doesn't count
    churn: number; // D-65: how much the heartbeat's maximum drops, for good, per shopper who gives up
    recoverAfterGameMs: number; // D-65: SYS-06's recovery waits this long after the last failed customer request
    rateLimit: { windowMs: number; burst: number }; // D-65: a rate-limited path answers 429 to an address past `burst` hits within `windowMs` recorded ms
  };
  minions: {
    periodGameMs: Record<MinionId, number>; // PRD §4 "Waves (Medium)"
    firstWaveGameMs: Record<MinionId, number>; // D-24
    waveDurationGameMs: number; // D-24
    successesPerWave: number; // D-41: a wave lands at most this many successes (a recorded exfil each)
    soulCapFraction: number; // D-41: minions take at most this share of the souls over a run (rounded down)
    alongsideDeath: boolean; // D-41: a wave and a Death move may run at once (the combo); never on Easy
  };
  doors: {
    visitCapFraction: number; // D-42: a visit to a big soul door stops once it has taken this share of the souls left when it started (rounded up)
    takeAllBelowFraction: number; // D-44: once fewer than this share of the total souls are left, one visit takes the rest
    pauseGraceGameMs: number; // D-45: a Death move stopped by anything but an IP block freezes in place this long before it is cut
  };
  proxies: {
    afterIpCuts: number; // D-46 (KI-78): after this many IP-block cuts in a row he switches to rotating proxies for the rest of the run
    pool: number; // D-46: addresses in one proxy pool; his lines rotate through them and only blocking all of them cuts him
  };
  stuckBreathers: number; // D-46 (KI-80): with nothing he can play for this many of the level's longest breathers, banishment counts only what he can reach
  taps: {
    everyGameMs: { min: number; max: number }; // D-42: the seeded wait before the next leaky tap opens (the first one too)
    maxOpen: number; // D-42: at most this many taps open at once
    dripEveryGameMs: number; // D-42: an open tap drips once per real minute
    dripFraction: number; // D-42: each drip takes this share of the total souls (rounded, at least 1)
  };
  assess: { everyGameMs: number }; // SYS-21 (D-114): the assessor refreshes its snapshot this often (and at once on an action or the ending)
  returns?: { pauseGameMs: { min: number; max: number } }; // D-283: Insanity only: banishment is a retreat, and the return no ending; he comes back after this seeded pause, through another door, until the shift ends. Waves and taps keep arriving all night too
  shiftGameMs: number; // D-118: the shift ends here (Easy ~4, Medium ~3 real min, D-260; Hard, Insanity, 15, D-282); the judge then picks a handover verdict
  decision: { windowGameMs: number; dip: number }; // SYS-25 (D-261): how long an alert waits for a decision, and the heartbeat it costs when it waits in vain
  notification: { windowGameMs: number }; // SYS-14 (D-112): the breach-notification window after confirmation, GDPR's 72 h compressed to the run length
  struggle: { idleGameMs: number; soulsWindowGameMs: number; soulsFraction: number; gapGameMs: number; unlocks: boolean }; // SYS-13 (D-113, D-114): struggling = no RELEVANT action for idleGameMs, souls down by soulsFraction within soulsWindowGameMs, or the same biggest gap standing for gapGameMs; unlocks (and shows) a suggestion on Medium/Hard only
  backupEveryGameMs: number; // DEF-17: hourly snapshots
  scenarioStartIso: string; // D-24
  /** SYS-08, D-31, D-42: the only variants Death may play of these moves, normally and once tipped off. Other variants stay for reference. */
  pinnedVariants: Partial<Record<MoveId, { normal: string[]; tippedOff: string[] }>>;
}

/** D-232 (tune): each detector's count within its window, in real seconds. Per address unless said otherwise. */
export interface AlertThresholds {
  burst: { count: number; windowRealS: number }; // requests from one address
  probes: { count: number; windowRealS: number }; // probe-looking paths (/wp-, .php, /.env, /.git, phpmyadmin, .bak, /.htaccess) from any address (a crawler wave rotates its addresses; no shopper asks for these)
  failedLogins: { count: number; windowRealS: number }; // 401s on /rest/user/login from one address
  failedLoginsAll: { count: number; windowRealS: number }; // 401s on /rest/user/login from any address (credential stuffing)
  slowFailedLogins: { count: number; windowRealS: number }; // 401s on /rest/user/login from one address over a long window: a slow password spray (ATK-04.b, one try every 10–12 s)
  searchErrors: { count: number; windowRealS: number }; // 5xx on /rest/products/search from one address (KI-236: customers' quoted searches answer 500 too, a few per address)
  apiPace: { count: number; windowRealS: number }; // requests to one scraped API route (/api/Users, /api/Products, /rest/memories, /support/logs), any address: waves rotate theirs
  feedback: { count: number; windowRealS: number }; // POST /api/Feedbacks, any address
}

const ALERTS: AlertThresholds = {
  burst: { count: 50, windowRealS: 10 }, // CUST.a's busiest address peaks at 38 in 10 s; the scans at 400+
  probes: { count: 10, windowRealS: 30 },
  failedLogins: { count: 5, windowRealS: 30 }, // a fumbling shopper fails three times in 15 s at most
  failedLoginsAll: { count: 20, windowRealS: 30 }, // CUST.a peaks at 4 in 30 s
  slowFailedLogins: { count: 8, windowRealS: 120 }, // (tune) ATK-04.b crosses it at its 8th try, ~80 s in; a fumbling shopper fails three times at most
  searchErrors: { count: 5, windowRealS: 60 },
  apiPace: { count: 15, windowRealS: 60 },
  feedback: { count: 5, windowRealS: 30 },
};

const MEDIUM: EngineConfig = {
  gameMsPerRealMs: 30,
  pausable: false,
  tickGameMs: 3_000,
  directorPeriodGameMs: 3 * REAL_S,
  breatherGameMs: { min: 8 * REAL_S, max: 12 * REAL_S }, // D-260 (approved 2026-11-26): the 3-minute night (was 15-25 s, D-258; 30-45 before)
  movesAtOnce: 2, // D-259, D-260 (approved 2026-11-26): a second move while a long one plays, on every level (was 1, D-41)
  ipResumeGameMs: 10 * REAL_S,
  pacing: { delayAtOpenAlerts: 2, bringForwardAfterQuietGameMs: 60 * REAL_S },
  returnDelayGameMs: 120 * REAL_S,
  patchDurationGameMs: 20 * GAME_MIN,
  firstMoveDelayRealMs: { min: 6_000, max: 9_000 }, // D-252 (approved 2026-11-26): the calm kept, shortened from 20-30 s
  bandage: { breathers: 1 },
  flag: { cooldownRealMs: 15_000 }, // D-239 (tune): the same on every level
  alerts: ALERTS,
  heartbeat: {
    drainPerRealMin: { openDoor: 3, minion: 1.5, plug: 33, defaced: 20, recover: 2 },
    dip: { 'DEF-07': 2, 'DEF-09': 10, 'DEF-13': 3, 'DEF-14': 10, 'DEF-16': 1 },
  },
  // D-65: a flag, a rate limit, a WAF rule or an IP block costs what it costs the customers (replaces D-46's interim feature weights).
  // Tuned on Medium, seed 1: everything off flatlines the shop in about 10 real minutes, search off alone in about 15.
  customers: {
    share: 0.4,
    cost: { page: 0.1, search: 1.5, login: 1, signup: 10, basket: 1.5, checkout: 4, feedback: 0.5, complaint: 3, 'password-reset': 2, ftp: 0.5 },
    giveUpAfter: 2,
    churn: 1,
    recoverAfterGameMs: 60 * REAL_S,
    rateLimit: { windowMs: 15_000, burst: 2 },
  },
  minions: {
    periodGameMs: { 'MIN-01': 120 * REAL_S, 'MIN-02': 180 * REAL_S, 'MIN-03': 240 * REAL_S, 'MIN-04': 300 * REAL_S },
    firstWaveGameMs: { 'MIN-01': 30 * REAL_S, 'MIN-02': 60 * REAL_S, 'MIN-03': 90 * REAL_S, 'MIN-04': 120 * REAL_S },
    waveDurationGameMs: 20 * REAL_S,
    successesPerWave: 1,
    soulCapFraction: 0.05,
    alongsideDeath: true,
  },
  doors: { visitCapFraction: 0.5, takeAllBelowFraction: 0.1, pauseGraceGameMs: 10 * REAL_S },
  proxies: { afterIpCuts: 3, pool: 24 },
  stuckBreathers: 2,
  taps: { everyGameMs: { min: 180 * REAL_S, max: 240 * REAL_S }, maxOpen: 2, dripEveryGameMs: 60 * REAL_S, dripFraction: 0.01 },
  assess: { everyGameMs: 1 * REAL_S },
  shiftGameMs: 3 * 60 * REAL_S, // D-118 (tune), D-260: the 3-minute night (was 11, D-259; 16 before)
  decision: { windowGameMs: 12 * REAL_S, dip: 3 }, // D-261 (tune)
  notification: { windowGameMs: 90 * GAME_MIN }, // D-112, D-260: the 72 h compressed to the 3-minute night (90 game minutes; 6 game hours before)
  struggle: { idleGameMs: 30 * REAL_S, soulsWindowGameMs: 30 * REAL_S, soulsFraction: 0.1, gapGameMs: 60 * REAL_S, unlocks: true }, // SYS-13; D-260: compressed with the 3-minute night (were 90 s, 2 min, 3 min; the gap window stays twice the idle one)
  backupEveryGameMs: 60 * GAME_MIN,
  scenarioStartIso: '2026-10-31T22:00:00Z',
  pinnedVariants: { 'ATK-08': { normal: ['d', 'e'], tippedOff: ['f', 'g'] } }, // D-42: the halves (D-63); .b/.c retired, .a test-only
};

export const CONFIG: Readonly<Record<Difficulty, EngineConfig>> = {
  easy: {
    ...MEDIUM, pausable: true, breatherGameMs: { min: 15 * REAL_S, max: 20 * REAL_S }, // D-260: was 25-35 s (D-258; 45-60 before)
    firstMoveDelayRealMs: { min: 8_000, max: 10_000 }, bandage: { breathers: 2 }, // D-230, D-231, D-252: the longest calm (was 25-30 s), and a rule that holds for two breathers
    minions: { ...MEDIUM.minions, alongsideDeath: false }, customers: { ...MEDIUM.customers, share: 0.2 },
    taps: { ...MEDIUM.taps, everyGameMs: { min: 240 * REAL_S, max: 300 * REAL_S } },
    struggle: { ...MEDIUM.struggle, unlocks: false }, // SYS-13: on Easy Kiro helps anyway (KIRO-03); nothing to unlock
    shiftGameMs: 4 * 60 * REAL_S, // D-260: the 3-minute night, a minute more on Easy (was 20)
    decision: { windowGameMs: 20 * REAL_S, dip: 2 }, // D-261
  },
  medium: MEDIUM,
  hard: {
    ...MEDIUM, breatherGameMs: { min: 5 * REAL_S, max: 8 * REAL_S } /* D-260: was 10-18 s (D-258; 20-35 before) */, minions: { ...MEDIUM.minions, successesPerWave: 2 }, customers: { ...MEDIUM.customers, share: 0.8 },
    firstMoveDelayRealMs: { min: 5_000, max: 8_000 }, // D-252: was 15-25 s
    pinnedVariants: { 'ATK-08': { normal: ['f', 'g'], tippedOff: ['f', 'g'] } },
    shiftGameMs: 15 * 60 * REAL_S, // D-282: Insanity's 15-minute night (was 2.5, D-260; 9, D-259; 13 before)
    // D-282: the notification window stays Medium's 90 game minutes (3 real min)
    struggle: { ...MEDIUM.struggle, idleGameMs: 90 * REAL_S, soulsWindowGameMs: 120 * REAL_S, gapGameMs: 180 * REAL_S }, // D-282: SYS-13's windows before D-260 compressed them
    decision: { windowGameMs: 10 * REAL_S, dip: 4 }, // D-261
    taps: { ...MEDIUM.taps, everyGameMs: { min: 120 * REAL_S, max: 180 * REAL_S } },
    returns: { pauseGameMs: { min: 30 * REAL_S, max: 45 * REAL_S } }, // D-283 (tune): he retreats, then comes back 30-45 real s later
  },
};
