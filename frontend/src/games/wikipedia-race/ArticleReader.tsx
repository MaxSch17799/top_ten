import { memo, useEffect, useMemo, useRef } from 'react';
import DOMPurify from 'dompurify';
import type { WikiArticle } from '../../../../shared/wikipediaRace';

/** HTML is sanitized at the proxy and again at the browser trust boundary. */
function ArticleReader({ article, disabled, loading, navigate }: {
  article: WikiArticle; disabled: boolean; loading: boolean; navigate(title: string): void;
}) {
  const root = useRef<HTMLElement>(null);
  const html = useMemo(() => DOMPurify.sanitize(article.html, { ADD_ATTR: ['data-wiki-title'], FORBID_TAGS: ['style', 'form'], FORBID_ATTR: ['style'] }), [article.html]);
  const markup = useMemo(() => ({ __html: html }), [html]);
  useEffect(() => { root.current?.scrollIntoView({ block: 'start' }); }, [article.revision]);
  return <article className={`wiki-reader ${loading ? 'is-loading' : ''}`} ref={root} aria-busy={loading} onClick={e => {
    const a = (e.target as Element).closest('a');
    if (!a || !root.current?.contains(a)) return;
    e.preventDefault();
    const title = a.getAttribute('data-wiki-title');
    if (title) { if (!disabled && !loading) navigate(title); return; }
    const hash = a.getAttribute('href');
    if (hash?.startsWith('#') && hash.length > 1) {
      try { root.current.querySelector(`#${CSS.escape(decodeURIComponent(hash.slice(1)))}`)?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); } catch { /* invalid fragment */ }
    }
  }} onAuxClick={e => e.preventDefault()} onContextMenu={e => { if ((e.target as Element).closest('a')) e.preventDefault(); }}>
    <div className="wiki-reader-kicker">{article.language === 'de' ? 'Aus Wikipedia, der freien Enzyklopädie' : 'From Wikipedia, the free encyclopedia'}</div>
    <h1>{article.title}</h1>
    <div className="wiki-article-content" dangerouslySetInnerHTML={markup} />
    <footer className="wiki-attribution">Wikipedia contributors · Text: <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>CC BY-SA 4.0</a> · <a href={article.sourceUrl} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>Source & authors (revision {article.revision})</a> · Article formatting adapted for this game.
      {!!article.mediaCredits?.length && <details><summary>Image sources, authors & individual licenses</summary><ul>{article.mediaCredits.map(credit => <li key={credit.url}><a href={credit.url} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>{credit.title.replace(/^(File|Datei):/, '')}</a></li>)}</ul></details>}
    </footer>
  </article>;
}
export default memo(ArticleReader);
