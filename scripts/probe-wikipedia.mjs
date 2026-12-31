const headers = { 'User-Agent': 'PartyWikipediaRace/1.0 (https://top-ten.pages.dev/)', 'Api-User-Agent': 'PartyWikipediaRace/1.0 (https://top-ten.pages.dev/)' };
for (const [language, title] of [['en', 'Einstein'], ['de', 'Mond'], ['en', 'Mercury']]) {
  const url = new URL(`https://${language}.wikipedia.org/w/api.php`);
  url.search = new URLSearchParams({ action: 'parse', page: title, redirects: '1', prop: 'text|links|revid', format: 'json', formatversion: '2' });
  const start = Date.now();
  try {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
    const body = await response.text();
    let data; try { data = JSON.parse(body); } catch { /* report below */ }
    console.log(JSON.stringify({ language, requested: title, status: response.status, ms: Date.now() - start, bytes: body.length, title: data?.parse?.title, pageid: data?.parse?.pageid, links: data?.parse?.links?.length, text: typeof data?.parse?.text, images: data?.parse?.text?.match(/<img[^>]+>/g)?.slice(0, 2), error: data?.error ?? (!data ? body.slice(0, 100) : undefined) }));
  } catch (error) { console.log(String(error)); }
}
