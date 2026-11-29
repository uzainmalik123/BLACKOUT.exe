// The desk's shared parts (UI-04, UI-09, UI-11, D-223, D-240): the meters' readings and what an action did to them,
// the incident feed, and the logs window (filterable, coloured by status class). The desk's three monitors and its
// Tools view gave way to the dock and its floating windows (D-234); the consoles are in Consoles.tsx, the terminal is
// the play screen's. Every number is read from the engine; every change goes through `engine.act` or `shell.run`.

import { useEffect, useMemo, useRef, useState } from 'react';
import { explainLine } from '../../content/explanations';
import { statusClass, type StatusClass } from '../../engine/detection';
import { renderCombined } from '../../engine/replay';
import type { AccessLine } from '../../engine/state';
import { lineSigns, type Visitors } from '../../engine/visitors';
import { SHOWN_LINES_MAX } from '../../rules/vocabulary';
import { DIAL } from '../shared/dial';
import type { Run } from './run';
import { newLines, newLinesWords, shopperLine } from './logview';
import { RowActions, type Act } from './Tools';
import './guide.css';
import { eventWords, clockAt } from './words';

export interface Meters {
  souls: number;
  total: number;
  heartbeat: number;
  max: number;
}

export const metersOf = (run: Run): Meters => {
  const w = run.engine.world;
  return { souls: w.souls.total - w.souls.stolen.length, total: w.souls.total, heartbeat: Math.round(w.heartbeat), max: Math.round(w.heartbeatMax) };
};

export interface Toast {
  id: number;
  ok: boolean;
  text: string;
  delta: string;
}

/** What an action did to the meters, in words ("🫀 −3 · 💀 −2"), or '' when nothing moved. */
export function deltaWords(a: Meters, b: Meters): string {
  const parts: string[] = [];
  if (b.heartbeat !== a.heartbeat) parts.push(`🫀 ${b.heartbeat > a.heartbeat ? '+' : '−'}${Math.abs(b.heartbeat - a.heartbeat)}`);
  if (b.max !== a.max) parts.push(`max ${b.max}`);
  if (b.souls !== a.souls) parts.push(`💀 −${a.souls - b.souls}`);
  return parts.join(' · ');
}

/** The incident feed: the last few things the player could have noticed (shown under the alerts window). */
export function Feed({ run }: { run: Run; tick: number }) {
  const w = run.engine.world;
  const lines: Array<{ id: number; t: number; text: string; tone: string }> = [];
  for (let i = w.events.length - 1; i >= 0 && lines.length < 4; i--) {
    const e = w.events[i]!;
    const words = eventWords(e);
    if (words) lines.push({ id: e.id, t: e.t, ...words });
  }
  return (
    <ol className="ns-feed" aria-label="Incident feed">
      {lines.map((l) => (
        <li key={l.id} className={`is-${l.tone}`}>
          <time>{clockAt(w, l.t)}</time> {l.text}
        </li>
      ))}
    </ol>
  );
}

// ------------------------------------------------------------------ the logs window

const LOG_LINES = 120;
const SCAN_LINES = 3000;

/** The access log's click filters (Easy and Medium, SYS-08): an address, a status class, a path fragment. */
export interface LogFilter {
  ip: string;
  status: StatusClass | '';
  path: string;
}

export const NO_FILTER: LogFilter = { ip: '', status: '', path: '' };

/** Whether an access line passes the click filters; an empty field passes everything. */
export function passes(l: Pick<AccessLine, 'ip' | 'status' | 'target'>, f: LogFilter): boolean {
  if (f.ip && l.ip !== f.ip.trim()) return false;
  if (f.status && statusClass(l.status) !== f.status) return false;
  if (f.path && !l.target.toLowerCase().includes(f.path.trim().toLowerCase())) return false;
  return true;
}

/** The filters as the DEF-01 query they amount to (the same search the terminal's grep would log). */
export function filterWords(f: LogFilter, text: string): string {
  return [f.ip && `ip ${f.ip.trim()}`, f.status && `status ${f.status}`, f.path && `path ${f.path.trim()}`, text.trim()].filter(Boolean).join(', ');
}

type LogTab = 'visitors' | 'access' | 'app';

/**
 * `pin` (the drill's coach, D-274): an access line's index to keep shown and in view, outlined by the coach, even once
 * newer lines have pushed it out of the window's newest lines (KI-234).
 *
 * D-292..D-293: on Easy the window opens on the Visitors view (Medium has it beside the raw log, Insanity raw only);
 * the log holds still while the pointer is over its lines or the player has scrolled up, with an "N new lines" pill;
 * on Easy shoppers' ordinary lines are hidden until shown; on Easy and Medium suspicious lines are marked.
 */
export function Logs({ run, tick, act, explain, pin }: { run: Run; tick: number; act: Act; explain: (line: string) => void; pin?: number | null }) {
  const dial = DIAL[run.difficulty];
  // the drill's coach points at raw lines (D-274): a training run opens on the raw log, every line shown
  const drill = !!run.engine.world.training;
  const [tab, setTab] = useState<LogTab>(dial.visitors === 'first' && !drill ? 'visitors' : 'access');
  const [filter, setFilter] = useState('');
  const [by, setBy] = useState<LogFilter>(NO_FILTER);
  const [follow, setFollow] = useState(true);
  const [shoppers, setShoppers] = useState(!dial.hideShoppers || drill);
  // holding still (D-293): the pointer over the lines, or scrolled up from the bottom; the log's length when it began
  const [hover, setHover] = useState(false);
  const [away, setAway] = useState(false);
  const [heldAt, setHeldAt] = useState<{ access: number; app: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const w = run.engine.world;
  const snapshot = () => ({ access: w.logs.access.length, app: w.logs.app.length });
  const hold = () => setHeldAt((h) => h ?? snapshot());
  const held = heldAt !== null;
  // the coach's drill keeps its own pinned line in view; a pinned run never hides lines
  const hideShoppers = !shoppers && tab === 'access' && !by.ip && pin == null;
  const unusual = useMemo(() => new Set(hideShoppers ? run.engine.visitors(50).unusual.map((v) => v.ip) : []), [hideShoppers, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const keepAccess = (l: AccessLine, f: string) => {
    if (!passes(l, by)) return false;
    if (hideShoppers && shopperLine(l, unusual)) return false;
    return !f || renderCombined(w, l).toLowerCase().includes(f);
  };
  const rows = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const out: Array<{ key: number; text: string; cls: string; ip?: string; signs?: string[] }> = [];
    if (tab === 'access') {
      const src = w.logs.access;
      const end = heldAt ? Math.min(heldAt.access, src.length) : src.length;
      for (let i = end - 1; i >= Math.max(0, end - SCAN_LINES) && out.length < LOG_LINES; i--) {
        const l = src[i]!;
        if (!passes(l, by)) continue;
        if (hideShoppers && shopperLine(l, unusual)) continue;
        const text = renderCombined(w, l);
        if (f && !text.toLowerCase().includes(f)) continue;
        out.push({ key: i, text, cls: `s${statusClass(l.status)}`, ip: l.ip, signs: dial.highlight ? lineSigns(l) : undefined });
      }
      if (pin != null && src[pin] && !out.some((r) => r.key === pin)) {
        const l = src[pin]!;
        out.push({ key: pin, text: renderCombined(w, l), cls: `s${statusClass(l.status)}`, ip: l.ip, signs: dial.highlight ? lineSigns(l) : undefined });
      }
    } else if (tab === 'app') {
      const src = w.logs.app;
      const end = heldAt ? Math.min(heldAt.app, src.length) : src.length;
      for (let i = end - 1; i >= Math.max(0, end - SCAN_LINES) && out.length < LOG_LINES; i--) {
        const text = src[i]!.text;
        if (f && !text.toLowerCase().includes(f)) continue;
        out.push({ key: i, text, cls: /error|fail|denied|exception/i.test(text) ? 's5xx' : 's2xx' });
      }
    }
    return out.reverse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, tab, filter, by, pin, heldAt, hideShoppers, unusual]);
  // while it holds, the lines that arrived since (with the same filters) wait behind the pill
  const waiting = !heldAt
    ? 0
    : tab === 'access'
      ? newLines(w.logs.access, heldAt.access, (l) => keepAccess(l, filter.trim().toLowerCase()))
      : tab === 'app'
        ? newLines(w.logs.app, heldAt.app, (l) => !filter.trim() || l.text.toLowerCase().includes(filter.trim().toLowerCase()))
        : 0;
  useEffect(() => {
    const pinned = pin != null ? box.current?.querySelector<HTMLElement>('[data-coach="line"]') : null;
    if (pinned && box.current) {
      // only this list scrolls (scrollIntoView would also scroll the window's frame)
      const b = box.current.getBoundingClientRect();
      const r = pinned.getBoundingClientRect();
      box.current.scrollTop += r.top - b.top - (b.height - r.height) / 2;
    }
    else if (follow && !held && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [rows, follow, pin, held]);
  // the pointer gone, back at the bottom and following: the log flows again
  const release = (h: boolean, a: boolean, f: boolean) => {
    if (!h && !a && f) setHeldAt(null);
  };
  const catchUp = () => {
    setHeldAt(snapshot());
    setAway(false);
    window.setTimeout(() => {
      if (box.current) box.current.scrollTop = box.current.scrollHeight;
    }, 0);
  };
  const search = () => {
    const q = filterWords(tab === 'access' ? by : NO_FILTER, filter);
    if (!q) return;
    const shown = rows.map((r) => r.text);
    act({ type: 'DEF-01', query: `${tab} log: ${q}`, shown: shown.slice(-SHOWN_LINES_MAX), shownTotal: shown.length });
  };
  const showLines = (ip: string) => {
    setBy({ ...NO_FILTER, ip });
    setTab('access');
  };
  const field = (k: 'ip' | 'path', placeholder: string) => (
    <input
      className="ns-filter"
      placeholder={placeholder}
      value={by[k]}
      spellCheck={false}
      onChange={(e) => setBy({ ...by, [k]: e.target.value })}
      onKeyDown={(e) => {
        if (e.key === 'Enter') search();
        e.stopPropagation();
      }}
      aria-label={`Filter by ${k === 'ip' ? 'address' : 'path'}`}
    />
  );
  const tabs: LogTab[] = dial.visitors === 'off' ? ['access', 'app'] : ['visitors', 'access', 'app'];
  const TAB_LABEL: Record<LogTab, string> = { visitors: 'visitors', access: dial.visitors === 'off' ? 'access.log' : 'raw access.log', app: 'app.log' };
  return (
    <div className="ns-logs">
      <div className="ns-tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'is-on' : ''} onClick={() => setTab(t)}>
            {TAB_LABEL[t]}
          </button>
        ))}
        {tab !== 'visitors' && (
          <>
            <input
              className="ns-filter"
              placeholder="filter… (Enter to search)"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') search();
                e.stopPropagation();
              }}
              aria-label="Filter the log"
            />
            <label className="ns-follow">
              <input
                type="checkbox"
                checked={follow}
                onChange={(e) => {
                  setFollow(e.target.checked);
                  if (!e.target.checked) hold();
                  else release(hover, away, true);
                }}
              />{' '}
              follow
            </label>
          </>
        )}
      </div>
      {tab === 'visitors' && <VisitorsView run={run} tick={tick} act={act} rowActions={dial.rowActions} onLines={showLines} />}
      {dial.investigate && tab === 'access' && (
        <div className="ns-tabs ns-logfilters">
          {field('ip', 'address')}
          <select className="ns-filter" value={by.status} onChange={(e) => setBy({ ...by, status: e.target.value as LogFilter['status'] })} aria-label="Filter by status">
            <option value="">any status</option>
            {(['2xx', '3xx', '4xx', '5xx'] as const).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          {field('path', 'path')}
          <button type="button" onClick={search}>
            Search
          </button>
          {(by.ip || by.status || by.path) && (
            <button type="button" onClick={() => setBy(NO_FILTER)}>
              clear
            </button>
          )}
          {dial.hideShoppers && (
            <label className="ns-follow" title="Lines from visitors who are only shopping, with nothing unusual in them">
              <input type="checkbox" checked={shoppers} onChange={(e) => setShoppers(e.target.checked)} /> show shoppers' lines
            </label>
          )}
        </div>
      )}
      {tab !== 'visitors' && (
        <div className="ns-logwrap">
          <div
            className="ns-loglines is-window"
            ref={box}
            onMouseEnter={() => {
              setHover(true);
              hold();
            }}
            onMouseLeave={() => {
              setHover(false);
              release(false, away, follow);
            }}
            onScroll={(e) => {
              const el = e.currentTarget;
              const up = el.scrollHeight - el.scrollTop - el.clientHeight > 24;
              setAway(up);
              if (up) hold();
              else release(hover, false, follow);
            }}
          >
            {rows.map((r) => {
              const why = r.signs && r.signs.length ? `⚠ ${r.signs.join(' · ')}\n` : '';
              return (
                <div
                  key={r.key}
                  className={`ns-logline ${r.cls}${why ? ' is-suspect' : ''}`}
                  data-coach={tab === 'access' && r.key === pin ? 'line' : undefined}
                  title={why + (dial.explainOnHover ? explainLine(r.text).text : 'Ask Kiro to explain this line')}
                  onClick={() => explain(r.text)}
                >
                  {dial.rowActions && r.ip && (
                    <>
                      <RowActions run={run} ip={r.ip} act={act} />{' '}
                    </>
                  )}
                  {dial.investigate && r.ip ? (
                    <button type="button" className="ns-ipbtn" title={`Show only ${r.ip}`} onClick={(e) => (e.stopPropagation(), setBy({ ...by, ip: r.ip! }))}>
                      {r.ip}
                    </button>
                  ) : null}
                  {dial.investigate && r.ip ? r.text.slice(r.ip.length) : r.text}
                </div>
              );
            })}
            {rows.length === 0 && <div className="ns-quiet">{filter || by.ip || by.status || by.path ? 'Nothing matches.' : hideShoppers ? 'Only shoppers so far.' : 'Quiet.'}</div>}
          </div>
          {waiting > 0 && (
            <button type="button" className="ns-newlines" onClick={catchUp}>
              {newLinesWords(waiting)}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The Visitors view (D-292): the last real minute's visitors from `engine.visitors()`, the unusual ones first with what
 * they did in plain words, the shoppers folded into one row. It holds still while the pointer is over it, so a row
 * never moves under the cursor.
 */
function VisitorsView({ run, tick, act, rowActions, onLines }: { run: Run; tick: number; act: Act; rowActions: boolean; onLines: (ip: string) => void }) {
  const [still, setStill] = useState<Visitors | null>(null);
  const [open, setOpen] = useState(false);
  const live = useMemo(() => run.engine.visitors(), [run, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const v = still ?? live;
  return (
    <div className="ns-loglines ns-visitors" onMouseEnter={() => setStill(live)} onMouseLeave={() => setStill(null)}>
      <p className="ns-visitors-head">The last minute, by visitor{still ? ' · held still while you read' : ''}</p>
      {v.unusual.length === 0 && <p className="ns-quiet">{v.shoppers.count ? 'Nobody unusual: only shoppers.' : 'Quiet.'}</p>}
      <ul className="ns-visitorlist">
        {v.unusual.map((u) => (
          <li key={u.ip} className="ns-visitor is-unusual">
            <div className="ns-visitor-top">
              <b>{u.ip}</b>
              <small>
                {u.requests.toLocaleString('en-US')} request{u.requests === 1 ? '' : 's'}
                {u.errors ? ` · ${u.errors.toLocaleString('en-US')} errors` : ''}
              </small>
              {rowActions && <RowActions run={run} ip={u.ip} act={act} />}
              <span className="ns-rowacts">
                <button type="button" className="ns-mini" onClick={() => onLines(u.ip)} title={`The raw lines from ${u.ip}`}>
                  show their lines
                </button>
              </span>
            </div>
            <span className="ns-visitor-did">{u.words}</span>
          </li>
        ))}
        {v.shoppers.count > 0 && (
          <li className="ns-visitor is-shoppers">
            <button type="button" className="ns-visitor-fold" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              {open ? '▾' : '▸'} {v.shoppers.count} shopper{v.shoppers.count === 1 ? '' : 's'} browsing normally
              <small> · {v.shoppers.requests.toLocaleString('en-US')} requests</small>
            </button>
            {open && (
              <div className="ns-visitor-ips">
                {v.shoppers.ips.map((ip) => (
                  <button key={ip} type="button" className="ns-ipbtn" onClick={() => onLines(ip)} title={`The raw lines from ${ip}`}>
                    {ip}
                  </button>
                ))}
              </div>
            )}
          </li>
        )}
      </ul>
    </div>
  );
}
