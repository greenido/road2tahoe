import { signDelayFor } from './traffic';
import type { NormalizedCmsSign } from '../types/tahoe';

/** Lower comes first. */
const RANK = { stopped: 0, delay: 1, chains: 2, hazard: 3, other: 4, routine: 5 };

const CLOSED = /\bCLOSED\b|\bCLOSURE\b|\bTURN\s+AROUND\b/;
/** Closures that don't close the road. */
const MINOR_CLOSURE =
  /\b(?:REST\s+AREA|VISTA\s+POINT|RAMPS?|LANES?|EXITS?|SCALES?|PARKING)(?:\s+(?:IS|ARE|AND|&|\d+))*\s+(?:CLOSED|CLOSURE)\b/g;
const DELAY =
  /\bDELAYS?\b|\bPREPARE\s+TO\s+STOP\b|\b(?:HEAVY|SLOW)\s+TRAFFIC\b(?!\s+(?:KEEP|USE))|\bTRAFFIC\s+AHEAD\b|\bLANES?\s+(?:CLOSED|BLOCKED)\b/;
const CHAINS = /\bCHAINS?\b/;
const HAZARD =
  /\bICE\b|\bICY\b|\bSNOW\b|\bSLICK\b|\bFOG\b|\bVISIBILITY\b|\bSMOKE\b|\bWINDS?\b|\bAVALANCHE\b|\bFLOOD(?:ED|ING)?\b|\bDEBRIS\b|\b(?:ROCK|MUD)\s?SLIDE\b/;
/** Campaigns and travel times: "4 DUI DEATHS", "MINUTES TO", "I-80 25 MIN AUBURN 37 MIN". */
const ROUTINE = /\bDUI\b|\bSEAT\s?BELTS?\b|\bMINUTES\s+TO\b|\b\d+\s+MIN\b.*\b\d+\s+MIN\b/;
const ROAD_NAMED = /\b(?:I|US|SR|HWY|HIGHWAY)[-\s]?(\d+)\b|\b(\d+)[NSEW]\b/g;

/** e.g. "89N / 89S CHAIN CONTROL" on US-50. */
function isOnlyAboutOtherRoads(page: string, route: string): boolean {
  const named = [...page.matchAll(ROAD_NAMED)].map((m) => m[1] ?? m[2]);
  return named.length > 0 && !named.includes(route.replace(/\D/g, ''));
}

/**
 * Wording we don't recognize ranks above campaigns and travel times, so an
 * unusual warning is never pushed below "DON'T DUI".
 */
function rankSign(sign: NormalizedCmsSign): number {
  const pages = [sign.phase1Lines, sign.phase2Lines].map((lines) =>
    lines.join(' ').toUpperCase().replace(/\s+/g, ' '),
  );
  const text = pages.join(' ');
  const delayMinutes = signDelayFor([sign], null)?.minutes ?? 0;

  if (delayMinutes >= 30 || CLOSED.test(text.replace(MINOR_CLOSURE, ''))) return RANK.stopped;
  if (delayMinutes > 0 || DELAY.test(text)) return RANK.delay;
  const chainPages = pages.filter((page) => CHAINS.test(page));
  if (chainPages.some((page) => !isOnlyAboutOtherRoads(page, sign.route))) return RANK.chains;
  if (chainPages.length > 0 || HAZARD.test(text)) return RANK.hazard;
  return ROUTINE.test(text) ? RANK.routine : RANK.other;
}

/** Most urgent first; equally urgent signs keep the order they came in. */
export function sortByUrgency(signs: NormalizedCmsSign[]): NormalizedCmsSign[] {
  return [...signs].sort((a, b) => rankSign(a) - rankSign(b));
}
