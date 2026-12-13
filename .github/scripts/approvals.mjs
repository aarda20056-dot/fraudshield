// Approval check (ORT-01). Decides whether a pull request has the approvals its
// card asks for and reports the verdict as the commit status "approvals".
//
// Who must approve: the `approver-N` labels on the issues the pull request
// belongs to (N = Kişi N, logins in .github/approvers.json). Without such a
// label, one approval from any other team member is enough. The author never
// approves their own pull request, and only team members' reviews count.
//
// A pull request belongs to: the issues it closes ("Closes #12"), the card in
// its title ("[K3-05] ..." or "[K5-03..K5-07] ...") and issues named in its
// title ("... (#96)").
//
// Usage (reads GITHUB_TOKEN and GITHUB_REPOSITORY):
//   node approvals.mjs pr <number>            one pull request
//   node approvals.mjs open                   every open pull request
//   node approvals.mjs push <before> <after>  a push to main (see approvals.yml)
//   --dry-run                                 print, write nothing to GitHub
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const CONTEXT = 'approvals';
const REVERT_PREFIX = 'revert/onaysiz-';

// ---- Pure rules -----------------------------------------------------------

const cardId = ({ prefix, no }) => `${prefix}-${String(no).padStart(2, '0')}`;

/** Card ids in the leading bracket of a title: "[K5-03..K5-07] x" → K5-03 … K5-07. */
export function cardIdsFromTitle(title) {
  const bracket = /^\[([^\]]+)\]/.exec((title || '').trimStart());
  if (!bracket) return [];
  const ids = [...bracket[1].matchAll(/([A-Z]+\d?)-(\d{2})/g)].map((m) => ({ prefix: m[1], no: Number(m[2]) }));
  if (ids.length === 2 && bracket[1].includes('..') && ids[0].prefix === ids[1].prefix && ids[0].no < ids[1].no) {
    const range = [];
    for (let no = ids[0].no; no <= ids[1].no; no += 1) range.push({ prefix: ids[0].prefix, no });
    return range.map(cardId);
  }
  return [...new Set(ids.map(cardId))];
}

/** Issue or pull request numbers written as "#12" in a title. */
export function numbersFromTitle(title) {
  return [...new Set([...(title || '').matchAll(/#(\d+)/g)].map((m) => Number(m[1])))];
}

/** Person numbers from label names: ["approver-2", "stage-1"] → [2]. */
export function personsFromLabels(labels) {
  return [...new Set(labels.map((name) => /^approver-(\d+)$/.exec(name)).filter(Boolean).map((m) => Number(m[1])))].sort((a, b) => a - b);
}

/**
 * The verdict for one pull request.
 * team: { "1": login, ... }; required: person numbers; reviews: GitHub review
 * objects, oldest first; cutoff: ignore reviews submitted after this ISO time.
 */
export function decide({ author, team, required, reviews, cutoff }) {
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const members = Object.entries(team).map(([person, login]) => ({ person: Number(person), login }));
  const latest = new Map();
  for (const review of reviews) {
    const login = review.user?.login;
    if (!login || same(login, author)) continue;
    if (!members.some((m) => same(m.login, login))) continue;
    if (!['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(review.state)) continue;
    if (cutoff && review.submitted_at > cutoff) continue;
    latest.set(login.toLowerCase(), review.state);
  }
  const stateOf = (login) => latest.get(login.toLowerCase());
  const approved = members.filter((m) => stateOf(m.login) === 'APPROVED');
  const changesRequested = members.filter((m) => stateOf(m.login) === 'CHANGES_REQUESTED');
  const missing = members.filter(
    (m) => required.includes(m.person) && !same(m.login, author) && stateOf(m.login) !== 'APPROVED',
  );
  const ok = missing.length === 0 && changesRequested.length === 0 && approved.length > 0;
  const name = (m) => `Kişi ${m.person} (${m.login})`;
  let description;
  if (ok) description = `Onaylar tamam: ${approved.map(name).join(', ')}`;
  else if (missing.length) description = `Eksik onay: ${missing.map(name).join(', ')}`;
  else if (changesRequested.length) description = `Değişiklik istendi: ${changesRequested.map(name).join(', ')}`;
  else description = 'Onay yok: en az 1 ekip üyesinin onayı gerekli';
  return { ok, approved, missing, changesRequested, description };
}

// ---- GitHub ---------------------------------------------------------------

// The host is fixed and every value put into a path is encoded, so nothing
// from the command line or the environment can point a request elsewhere.
const API = 'https://api.github.com';
const [OWNER = '', NAME = ''] = (process.env.GITHUB_REPOSITORY || '').split('/');
const REPO = `${encodeURIComponent(OWNER)}/${encodeURIComponent(NAME)}`;
const DRY_RUN = process.argv.includes('--dry-run');

/** One line of terminal or workflow-file output: no line breaks from titles or API text. */
const oneLine = (value) => String(value).replace(/[\r\n\u2028\u2029]+/g, ' ');

async function request(method, path, payload) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'fraudshield-approvals',
    },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.status === 204 ? null : res.json();
}

async function list(path) {
  const all = [];
  for (let page = 1; ; page += 1) {
    const items = await request('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
    all.push(...items);
    if (items.length < 100) return all;
  }
}

let issueCache;
/** Every issue of the repository (not pull requests): number → { number, title, labels }. */
function issues() {
  issueCache ??= list(`/repos/${REPO}/issues?state=all`).then(
    (items) =>
      new Map(
        items
          .filter((item) => !item.pull_request)
          .map((item) => [item.number, { number: item.number, title: item.title, labels: item.labels.map((l) => l.name) }]),
      ),
  );
  return issueCache;
}

async function closingIssueNumbers(number) {
  const query = `query($owner: String!, $name: String!, $number: Int!) {
    repository(owner: $owner, name: $name) {
      pullRequest(number: $number) { closingIssuesReferences(first: 50) { nodes { number } } }
    }
  }`;
  const body = await request('POST', '/graphql', { query, variables: { owner: OWNER, name: NAME, number } });
  if (body.errors) throw new Error(`GraphQL: ${JSON.stringify(body.errors).slice(0, 300)}`);
  return body.data.repository.pullRequest.closingIssuesReferences.nodes.map((node) => node.number);
}

function team() {
  return JSON.parse(readFileSync(new URL('../approvers.json', import.meta.url), 'utf8'));
}

async function evaluate(pr, { cutoff } = {}) {
  const all = await issues();
  const linked = new Map();
  for (const number of [...(await closingIssueNumbers(pr.number)), ...numbersFromTitle(pr.title)]) {
    if (all.has(number)) linked.set(number, all.get(number));
  }
  for (const card of cardIdsFromTitle(pr.title)) {
    for (const issue of all.values()) if (issue.title.startsWith(`[${card}]`)) linked.set(issue.number, issue);
  }
  const cards = [...linked.values()].sort((a, b) => a.number - b.number);
  const required = personsFromLabels(cards.flatMap((issue) => issue.labels));
  const reviews = await list(`/repos/${REPO}/pulls/${Number(pr.number)}/reviews`);
  const verdict = decide({ author: pr.user.login, team: team(), required, reviews, cutoff });
  return { ...verdict, cards, required };
}

function report(pr, result) {
  const cards = result.cards.length
    ? result.cards.map((issue) => {
        const persons = personsFromLabels(issue.labels);
        const who = persons.length ? persons.map((p) => `Kişi ${p}`).join(', ') : 'herhangi 1 ekip üyesi';
        return `- #${issue.number} ${issue.title} → onay: ${who}`;
      })
    : ['- Kart bulunamadı (başlıkta `[K?-??]` ya da açıklamada `Closes #no` yok) → onay: herhangi 1 ekip üyesi'];
  const lines = [
    `### ${result.ok ? '✅' : '❌'} PR #${pr.number}: ${result.description}`,
    '',
    `PR sahibi: ${pr.user.login} (kendi PR'ını onaylayamaz)`,
    '',
    ...cards,
    '',
  ].map(oneLine);
  for (const line of lines) console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
}

async function postStatus(sha, result) {
  if (DRY_RUN) return;
  const run =
    process.env.GITHUB_RUN_ID && `${process.env.GITHUB_SERVER_URL}/${REPO}/actions/runs/${process.env.GITHUB_RUN_ID}`;
  await request('POST', `/repos/${REPO}/statuses/${encodeURIComponent(sha)}`, {
    state: result.ok ? 'success' : 'failure',
    context: CONTEXT,
    description: result.description.slice(0, 140),
    ...(run ? { target_url: run } : {}),
  });
}

function output(values) {
  for (const [key, value] of Object.entries(values)) {
    const line = oneLine(`${key}=${value}`);
    console.log(line);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${line}\n`);
  }
}

// ---- Modes ----------------------------------------------------------------

async function checkPullRequest(number) {
  const pr = await request('GET', `/repos/${REPO}/pulls/${Number(number)}`);
  const result = await evaluate(pr);
  report(pr, result);
  if (pr.state === 'open') await postStatus(pr.head.sha, result);
}

async function checkOpenPullRequests() {
  const open = await list(`/repos/${REPO}/pulls?state=open`);
  const results = await Promise.all(open.map((pr) => evaluate(pr)));
  open.forEach((pr, index) => report(pr, results[index]));
  await Promise.all(open.map((pr, index) => postStatus(pr.head.sha, results[index])));
}

/**
 * A push to main is fine only when its last commit is the merge of a pull
 * request that had its approvals at merge time. Anything else (a merge without
 * the approvals, a direct push) is a violation; approvals.yml then opens a pull
 * request that undoes the push. Pull requests from revert/onaysiz-* branches are
 * reported but never undone again, so two reverts cannot chase each other.
 */
async function checkPush(before, after) {
  if (/^0+$/.test(before)) return output({ violation: false, revert: false });
  const short = after.slice(0, 7);
  const candidates = await request('GET', `/repos/${REPO}/commits/${encodeURIComponent(after)}/pulls`);
  const pr = candidates.find((item) => item.merged_at && item.merge_commit_sha === after);
  let reason;
  let revert = true;
  let title;
  if (pr) {
    const result = await evaluate(pr, { cutoff: pr.merged_at });
    report(pr, result);
    if (result.ok) return output({ violation: false, revert: false });
    reason = `PR #${pr.number} gerekli onaylar olmadan main'e birleştirildi. ${result.description}.`;
    title = `Geri al: PR #${pr.number} onaysız birleştirildi (${short})`;
    if (pr.head.ref.startsWith(REVERT_PREFIX)) revert = false;
  } else {
    reason = `${short} commit'i PR olmadan doğrudan main'e gönderildi.`;
    title = `Geri al: main'e doğrudan push (${short})`;
  }
  const body = [
    `**${reason}**`,
    '',
    "`main` dalına her değişiklik PR ile ve kartındaki onaycıların onayıyla girer (`docs/contributing.md`). Bu PR'ı iş akışı otomatik açtı; birleştirilirse o değişiklik `main`'den çıkar.",
    '',
    '- Değişiklik kalacaksa: eksik onaylar asıl PR üzerinde alınır, sonra bu PR birleştirilmeden kapatılır.',
    "- Değişiklik çıkacaksa: bu PR onaylanıp birleştirilir. Aynı işi sonra geri getirmek için bu PR'ın geri alınması (revert) yeni bir PR olarak açılır.",
    '',
    `Geri alınan aralık: \`${before.slice(0, 7)}..${short}\``,
    '',
  ].join('\n');
  writeFileSync('revert-body.md', body);
  console.log(oneLine(`::error::${reason}`));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ❌ ${oneLine(reason)}\n`);
  output({ violation: true, revert, title, branch: `${REVERT_PREFIX}${short}` });
}

async function main() {
  const [mode, ...rest] = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
  if (!process.env.GITHUB_TOKEN || !OWNER || !NAME) throw new Error('GITHUB_TOKEN and GITHUB_REPOSITORY are required');
  const isSha = (value) => /^[0-9a-f]{40}$/.test(value);
  if (mode === 'pr' && /^\d+$/.test(rest[0] || '')) return checkPullRequest(Number(rest[0]));
  if (mode === 'open') return checkOpenPullRequests();
  if (mode === 'push' && rest.length === 2 && rest.every(isSha)) return checkPush(rest[0], rest[1]);
  throw new Error('usage: approvals.mjs pr <number> | open | push <before-sha> <after-sha> [--dry-run]');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
  } catch (error) {
    console.error(oneLine(error.message));
    process.exit(1);
  }
}
