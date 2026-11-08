// LeetCode: there is no official API, so this uses the same public GraphQL endpoint the website uses.
// It reads your public profile (solved counts, contest rating) and the upcoming contests.
// Best effort: if LeetCode changes or blocks the request, the app shows a message and keeps working.

const BASE = process.env.LC_API_BASE || 'https://leetcode.com';
const SITE = 'https://leetcode.com';
const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

async function gql(query, variables) {
  let res;
  try {
    res = await fetch(BASE + '/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Referer: SITE + '/', Origin: SITE, 'User-Agent': BROWSER_UA },
      body: JSON.stringify({ query, variables: variables || {} }),
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) {
    throw new Error(e.name === 'TimeoutError' ? 'leetcode.com took too long to answer' : 'Could not reach leetcode.com (check your internet connection)');
  }
  const text = await res.text();
  if (!res.ok) throw new Error('HTTP ' + res.status + ' from leetcode.com');
  let j;
  try {
    j = JSON.parse(text);
  } catch (e) {
    throw new Error('LeetCode sent an unexpected reply (it may be blocking automated requests)');
  }
  if (j.errors && !j.data) throw new Error('LeetCode: ' + ((j.errors[0] && j.errors[0].message) || 'API error'));
  return j.data || {};
}

function counts(matched) {
  const out = { solved: null, easy: null, medium: null, hard: null };
  const arr = (matched && matched.submitStats && matched.submitStats.acSubmissionNum) || [];
  for (const e of arr) {
    const d = String(e.difficulty || '').toLowerCase();
    if (d === 'all') out.solved = e.count;
    else if (d === 'easy' || d === 'medium' || d === 'hard') out[d] = e.count;
  }
  if (out.solved == null && arr.length) out.solved = arr.reduce((n, e) => (String(e.difficulty).toLowerCase() === 'all' ? n : n + (e.count || 0)), 0);
  return out;
}

// Fetches your profile and stores the numbers in data.lc. Throws if the user does not exist.
async function profile(handle, data) {
  const d1 = await gql(
    'query userProfile($username: String!) { matchedUser(username: $username) { username submitStats: submitStatsGlobal { acSubmissionNum { difficulty count } } } }',
    { username: handle }
  );
  if (!d1.matchedUser) throw new Error('LeetCode user "' + handle + '" was not found (use the username from your profile link)');
  const c = counts(d1.matchedUser);

  let rating = null;
  let max = null;
  let contests = 0;
  let top = null;
  try {
    const d2 = await gql(
      'query userContestRankingInfo($username: String!) { userContestRanking(username: $username) { attendedContestsCount rating topPercentage } userContestRankingHistory(username: $username) { attended rating } }',
      { username: handle }
    );
    const r = d2.userContestRanking;
    if (r && r.rating != null) {
      rating = Math.round(r.rating);
      contests = r.attendedContestsCount || 0;
      top = r.topPercentage != null ? r.topPercentage : null;
      const hist = (d2.userContestRankingHistory || []).filter((h) => h && h.attended && h.rating != null).map((h) => h.rating);
      max = hist.length ? Math.round(Math.max.apply(null, hist.concat([r.rating]))) : rating;
    }
  } catch (e) {
    /* the solved count still works, only the contest rating is missing */
  }

  data.lc = { solved: c.solved, easy: c.easy, medium: c.medium, hard: c.hard, rating, max, contests, top, at: Date.now() };
  return { solved: c.solved, rating };
}

async function contests() {
  const d = await gql('query { upcomingContests { title titleSlug startTime duration } }');
  const now = Date.now();
  return (d.upcomingContests || [])
    .map((c) => ({
      platform: 'lc',
      id: c.titleSlug,
      name: c.title,
      start: c.startTime * 1000,
      end: (c.startTime + c.duration) * 1000,
      url: SITE + '/contest/' + c.titleSlug,
    }))
    .filter((c) => !isNaN(c.start) && !isNaN(c.end) && c.end > now);
}

module.exports = { profile, contests, counts };
