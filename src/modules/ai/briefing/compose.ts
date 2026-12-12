// Pure briefing text from facts. Used as the offline answer and as the fallback, so a briefing always goes out.
export interface BriefingFacts {
  firstName: string;
  visitsToday: { code: string; time: string; lead: string }[];
  tasksDueToday: number;
  tasksOverdue: number;
  newLeads: number;
  hotQuiet: { code: string; name: string; days: number }[];
  renewalsSoon: { code: string; days: number }[];
  slaBreaches: number;
}

export interface Briefing {
  headline: string;
  points: string[];
  focus: string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function composeBriefing(f: BriefingFacts): Briefing {
  const points: string[] = [];
  if (f.visitsToday.length) {
    const list = f.visitsToday.slice(0, 3).map((v) => `${v.time} with ${v.lead}`).join(', ');
    points.push(`${plural(f.visitsToday.length, 'site visit')} today: ${list}${f.visitsToday.length > 3 ? ' and more' : ''}.`);
  }
  if (f.tasksDueToday || f.tasksOverdue) {
    const bits = [f.tasksDueToday ? `${f.tasksDueToday} due today` : '', f.tasksOverdue ? `${f.tasksOverdue} overdue` : ''].filter(Boolean).join(', ');
    points.push(`Tasks: ${bits}.`);
  }
  if (f.newLeads) points.push(`${plural(f.newLeads, 'new lead')} came to you since yesterday.`);
  if (f.slaBreaches) points.push(`${plural(f.slaBreaches, 'lead')} still waiting for a first call past the SLA.`);
  if (f.hotQuiet.length) {
    const list = f.hotQuiet.slice(0, 3).map((l) => `${l.name} (${l.code}, ${l.days} days)`).join(', ');
    points.push(`Hot leads gone quiet: ${list}.`);
  }
  if (f.renewalsSoon.length) points.push(`${plural(f.renewalsSoon.length, 'lease')} up for renewal in the next 30 days, the nearest in ${f.renewalsSoon[0]!.days} days.`);

  let focus = 'A clear day. Good time to call back older leads and refresh your listings.';
  if (f.slaBreaches) focus = 'Call the leads waiting past the SLA first.';
  else if (f.tasksOverdue) focus = 'Clear the overdue tasks before noon.';
  else if (f.hotQuiet.length) focus = `Call ${f.hotQuiet[0]!.name} today; hot leads cool fast.`;
  else if (f.visitsToday.length) focus = 'Confirm today\'s visits with each client an hour before.';

  const headline = points.length ? `Good morning ${f.firstName}, here is your day.` : `Good morning ${f.firstName}, nothing urgent today.`;
  return { headline, points, focus };
}

export function briefingText(b: Briefing): string {
  return [b.headline, ...b.points.map((p) => `- ${p}`), `Focus: ${b.focus}`].join('\n');
}
