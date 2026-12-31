import type { CSSProperties, ReactNode } from 'react';
import {
  SEA_COLOURS,
  SEA_TYPES,
  type SeaCard,
  type SeaType,
} from '../../../../shared/seaSaltPaper';
import type { SeaLanguage } from './i18n';

/** Original vector silhouettes and fold facets, drawn for this adaptation. */
export function SeaArt({ type }: { type: SeaType | 'back' }) {
  const fish = (
    <>
      <path d="M18 47 55 23 79 43 97 29 92 67 78 52 52 72Z" />
      <path className="fold" d="m18 47 37-24-6 26 30-6-27 29Z" />
      <circle className="eye" cx="35" cy="43" r="2.5" />
    </>
  );
  const penguin = (
    <>
      <path d="m45 12 22 8 13 27-11 32-33-2-9-33Z" />
      <path className="fold" d="m45 12 5 32-14 33-9-33Z" />
      <path fill="#f9f3df" d="m50 37 13 2 7 29-26 1Z" />
      <path
        fill="#e9b364"
        d="m55 29 17 5-15 6ZM36 77l15-1-1 7H31Zm22 0 12 1 9 6H58Z"
      />
      <circle className="eye" cx="61" cy="27" r="2" />
    </>
  );
  const person = (
    <>
      <path d="m40 38 17-10 13 17-12 11 19 18-14 7-20-25-20 11-4-11Z" />
      <path className="fold" d="m40 38 4 18 14-1-1-27Z" />
      <path d="m53 10 15 5-4 14-16-1-4-10Z" />
    </>
  );
  const drawings: Record<SeaType | 'back', ReactNode> = {
    crab: (
      <>
        <path d="m32 37 27-10 24 18-8 22-38 1-17-19Z" />
        <path className="fold" d="m32 37 22 15 29-7-8 22-21-15-17 16Z" />
        <path d="M29 43 10 32 5 11 20 23 29 12 31 34Zm45-3 19-9 4-20 13 17-10 23-17 3ZM35 62 19 70 9 84l20-8 13-10Zm26 5 15 9 14 10-5-17-13-10Z" />
        <circle className="eye" cx="43" cy="36" r="2" />
        <circle className="eye" cx="64" cy="35" r="2" />
      </>
    ),
    boat: (
      <>
        <path d="M7 49h98L81 76H31Z" />
        <path className="fold" d="m7 49 49 10 25 17H31Z" />
        <path fill="#fbf6e8" d="m24 46 30-34 29 34Z" />
        <path className="fold" d="M54 12v34h29Z" />
      </>
    ),
    fish,
    shark: (
      <>
        <path d="m8 51 39-20 6-23 17 25 18 12 20-14-5 32-18-11-28 17-18-9Z" />
        <path className="fold" d="m8 51 47-3 15-15-13 36-18-9Z" />
        <path fill="#faf3de" d="m18 54 28 3-8 6Z" />
        <circle className="eye" cx="27" cy="46" r="2" />
      </>
    ),
    swimmer: (
      <>
        <g transform="rotate(16 56 45)">{person}</g>
        <path className="wave" d="M6 75q13-10 25 0t25 0 25 0 25 0" />
      </>
    ),
    shell: (
      <>
        <path d="M13 40 28 20 52 13l27 8 19 23-15 33-34 8-28-16Z" />
        <path
          className="fold"
          d="m52 13-3 72 30-64-13 57 32-34-49 41-28-16 32 5-40-34 36 45L28 20Z"
        />
        <path className="crease" d="m49 85 3-72M49 85 28 20m21 65 30-64" />
      </>
    ),
    octopus: (
      <>
        <path d="m35 18 27-7 21 21-7 29-15 5-26-12-9-16Z" />
        <path d="m34 46-19 21 13 14 8-9-10-4 18-14 4 24 15 9 9-11-15-1-1-19 22 22 18-8-5-12-5 9-16-25Z" />
        <path className="fold" d="m35 18 17 26 31-12-7 29-15 5-9-22-17 10Z" />
        <circle className="eye" cx="43" cy="35" r="2" />
        <circle className="eye" cx="65" cy="36" r="2" />
      </>
    ),
    penguin,
    sailor: (
      <>
        <path d="m34 38 28-3 18 34-17 12-20-10-17 7Z" />
        <path className="fold" d="m34 38 13 20-4 13-17 7Z" />
        <path fill="#faf5e8" d="m40 39 8 16 9-18Z" />
        <path d="m39 16 22-3 7 15-17 12-17-13Z" />
        <path fill="#faf5e8" d="m31 17 9-9 23-1 9 11Z" />
        <path className="crease" d="m46 53 22 3m-22 9 26 2" />
      </>
    ),
    lighthouse: (
      <>
        <path d="m43 26 23-1 13 57H30Z" />
        <path className="fold" d="m55 26 11-1 13 57H55Z" />
        <path fill="#faf3de" d="m39 43 31-2 3 12-36 3Z" />
        <path d="m35 25 18-16 20 16ZM39 23h29v10H39Z" />
        <path className="beam" d="m29 24-22-9v27Zm49 0 25-9v27Z" />
      </>
    ),
    shoal: (
      <>
        <g transform="translate(-7 -7) scale(.7)">{fish}</g>
        <g transform="translate(39 36) scale(.58)">{fish}</g>
        <g transform="translate(0 45) scale(.45)">{fish}</g>
      </>
    ),
    colony: (
      <>
        <g transform="translate(-7 15) scale(.73)">{penguin}</g>
        <g transform="translate(45 29) scale(.57)">{penguin}</g>
      </>
    ),
    captain: (
      <>
        <path d="M32 44h43l14 38H20Z" />
        <path className="fold" d="m53 44 22 0 14 38H53Z" />
        <path fill="#f8f3df" d="m37 44 16 18 16-18-10 31H46Z" />
        <path d="m39 18 25-3 7 22-18 10-17-15Z" />
        <path fill="#faf3de" d="m28 17 8-13h36l9 13Z" />
        <path d="M33 17h44v6H33Z" />
        <path className="crease" d="M30 64h9m29 0h10" />
      </>
    ),
    mermaid: (
      <>
        <path d="m46 28 22 8-12 24 19 6 12-8-4 22-31 4-19-23 12-17Z" />
        <path className="fold" d="m46 28 8 22-21 11 19 23 1-25 22 7-19-6Z" />
        <path d="m45 7 21 7 1 16-21 5-12-15Z" />
        <path fill="#edcd76" d="m45 7 21 7 5 21-12-9-4-13-21 7Z" />
        <path d="m43 35-23 8-6-8 5 16 28-6Z" />
        <path className="crease" d="m70 73 13 7M35 62l18-3" />
      </>
    ),
    back: (
      <>
        <path d="M12 48h89L79 73H33Z" />
        <path className="fold" d="m12 48 43 10 24 15H33Z" />
        <path d="m29 44 25-30 28 30Z" />
        <path className="fold" d="M54 14v30h28Z" />
        <path className="wave" d="M15 85q13-9 26 0t26 0 26 0" />
      </>
    ),
  };
  return (
    <svg
      viewBox="0 0 112 96"
      className={`sea-art sea-art-${type}`}
      aria-hidden="true"
    >
      {drawings[type]}
    </svg>
  );
}
export default function Card({
  card,
  language = 'en',
  back = false,
}: {
  card?: SeaCard;
  language?: SeaLanguage;
  back?: boolean;
}) {
  if (back || !card)
    return (
      <div className="sea-card sea-card-back">
        <span>
          SEA SALT
          <br />& PAPER
        </span>
        <SeaArt type="back" />
        <small>≈ ≈ ≈</small>
      </div>
    );
  const d = SEA_TYPES[card.type],
    colour = SEA_COLOURS[card.colour];
  const hint =
    language === 'de'
      ? d.hint
          .replace('boat', 'Boot')
          .replace('fish', 'Fisch')
          .replace('penguin', 'Pinguin')
          .replace('sailor', 'Matrose')
          .replace('colour', 'Farbe')
      : d.hint;
  return (
    <div
      className={`sea-card sea-colour-${card.colour}`}
      style={{ '--card-colour': colour.hex } as CSSProperties}
    >
      <div className="sea-card-top">
        <span>
          {d.category === 'duo'
            ? 'Ⅱ'
            : d.category === 'collector'
              ? '≋'
              : d.category === 'multiplier'
                ? '×'
                : '✧'}
        </span>
        <abbr title={colour[language]}>{colour.code}</abbr>
      </div>
      <SeaArt type={card.illustration} />
      <strong className="sea-card-name">{d[language]}</strong>
      <span className="sea-card-hint">{hint}</span>
      <small className="sea-card-count">×{d.count}</small>
    </div>
  );
}
