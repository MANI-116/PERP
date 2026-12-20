import type { CSSProperties } from 'react';

/**
 * Candle motion, from design/perpx-design/desktop/Waking.dc.html. Sleeping: grey, eyes closed, breathing,
 * floating z. Awake: green, eyes open, the nightcap flies off, one stretch-and-hop, then a blink now and
 * then. Ready: the candles hop in turn. globals.css turns every animation and transition off for
 * `prefers-reduced-motion: reduce`, which keeps the colour and eye changes and drops the movement.
 */
export const CANDLE_CSS = `
.wk-cnd{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;width:112px;max-width:100%;padding:0;border:0;background:none;cursor:pointer}
.wk-cnd svg{overflow:visible;display:block}
.wk-bod{transform-box:fill-box;transform-origin:50% 100%;animation:wk-br 3.4s ease-in-out infinite}
.wk-sk{fill:#3A4552;transition:fill .7s var(--ease)}
.wk-wk{stroke:#3A4552;transition:stroke .7s var(--ease)}
.wk-aw .wk-sk{fill:var(--color-long)}
.wk-aw .wk-wk{stroke:var(--color-long)}
.wk-eo{opacity:0}.wk-ec{opacity:1}
.wk-sm,.wk-ck{opacity:0;transition:opacity .4s}
.wk-aw .wk-eo,.wk-aw .wk-sm{opacity:1}.wk-aw .wk-ec{opacity:0}.wk-aw .wk-ck{opacity:.35}
.wk-pk .wk-e1{opacity:1}.wk-pk .wk-c1{opacity:0}
.wk-aw .wk-bod{animation:wk-hop .95s var(--ease)}
.wk-aw .wk-eo{transform-box:fill-box;transform-origin:center;animation:wk-bl 4.2s 1.2s infinite}
.wk-up .wk-bod{animation:wk-wave 1.5s ease-in-out infinite}
.wk-cap{transform-box:fill-box;transform-origin:20% 100%;transition:transform .9s var(--ease),opacity .7s .15s}
.wk-aw .wk-cap{transform:translate(46px,-64px) rotate(70deg);opacity:0}
.wk-zz{position:absolute;right:-8px;top:-4px;width:30px;height:40px;font-weight:500;color:var(--color-muted);transition:opacity .3s}
.wk-zz span{position:absolute;opacity:.9;animation:wk-zf 3.4s ease-out infinite}
.wk-aw .wk-zz,.wk-pk .wk-zz{opacity:0}
.wk-in{animation:wk-fi .6s var(--ease)}
.wk-in2{animation:wk-fj .6s var(--ease)}
@keyframes wk-br{50%{transform:scale(1.035,.94)}}
@keyframes wk-hop{0%{transform:scale(1.04,.92)}18%{transform:scale(1.14,.76)}45%{transform:translateY(-30px) scale(.9,1.16)}70%{transform:translateY(0) scale(1.08,.9)}100%{transform:none}}
@keyframes wk-wave{0%,45%,100%{transform:none}12%{transform:translateY(-14px) scale(.96,1.05)}26%{transform:scale(1.05,.94)}}
@keyframes wk-bl{0%,94%,100%{transform:none}97%{transform:scaleY(.1)}}
@keyframes wk-zf{0%{transform:translate(0,10px) scale(.6);opacity:0}35%{opacity:.9}100%{transform:translate(16px,-34px) scale(1.1);opacity:0}}
@keyframes wk-fi{from{opacity:0;transform:translateY(8px)}}
@keyframes wk-fj{from{opacity:0;transform:translateY(8px)}}
`;

/** Body height per candle; the middle one wears the nightcap. */
const SHAPES = [
  { height: 166, body: 92, cap: false },
  { height: 202, body: 128, cap: true },
  { height: 182, body: 108, cap: false },
] as const;

type CandleProps = {
  index: 0 | 1 | 2;
  label: string;
  awake: boolean;
  /** Clicked while asleep: one eye opens for a moment. */
  poked: boolean;
  /** Everything is awake: hop in turn. */
  hopping: boolean;
  onPoke: () => void;
};

export function Candle({ index, label, awake, poked, hopping, onPoke }: CandleProps) {
  const shape = SHAPES[index];
  const bottom = 44 + shape.body;
  const classes = ['wk-cnd', awake ? 'wk-aw' : poked ? 'wk-pk' : '', hopping ? 'wk-up' : ''].filter(Boolean);
  // Hop in turn when ready; otherwise breathe out of step with each other.
  const delay = hopping ? `${index * 0.16}s` : awake ? '0s' : `${-index * 0.9}s`;

  return (
    <button
      type="button"
      className={classes.join(' ')}
      onClick={onPoke}
      aria-label={`${label}, ${awake ? 'awake' : 'sleeping'}`}
      data-state={awake ? 'awake' : poked ? 'poked' : 'sleeping'}
    >
      <span className="wk-zz" aria-hidden="true">
        {[0, 1, 2].map((z) => (
          <span
            key={z}
            style={{ left: z * 9, top: 20 - z * 10, fontSize: 15 + z * 4, animationDelay: `${index * 0.7 + z * 1.1}s` }}
          >
            z
          </span>
        ))}
      </span>
      <svg aria-hidden="true" width="96" height={shape.height} viewBox={`0 0 96 ${shape.height}`}>
        <g className="wk-bod" style={{ animationDelay: delay } as CSSProperties}>
          <path className="wk-wk" d={`M48 24V54M48 ${bottom}V${shape.height}`} strokeWidth="5" strokeLinecap="round" />
          <rect className="wk-sk" x="14" y="44" width="68" height={shape.body} rx="16" />
          <path
            className="wk-ec wk-c1"
            d="M29 78q6 6 12 0"
            fill="none"
            stroke="var(--color-text)"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <g className="wk-eo wk-e1">
            <circle cx="35" cy="78" r="5" fill="var(--color-bg)" />
            <circle cx="36.8" cy="76.2" r="1.6" fill="#FFFFFF" />
          </g>
          <path
            className="wk-ec wk-c2"
            d="M55 78q6 6 12 0"
            fill="none"
            stroke="var(--color-text)"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <g className="wk-eo wk-e2">
            <circle cx="61" cy="78" r="5" fill="var(--color-bg)" />
            <circle cx="62.8" cy="76.2" r="1.6" fill="#FFFFFF" />
          </g>
          <path
            className="wk-sm"
            d="M42 91q6 7 12 0"
            fill="none"
            stroke="var(--color-bg)"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <circle className="wk-ck" cx="25" cy="90" r="5" fill="#FFFFFF" />
          <circle className="wk-ck" cx="71" cy="90" r="5" fill="#FFFFFF" />
          {shape.cap && (
            <g className="wk-cap">
              <path d="M22 53C26 22 52 6 86 30C74 26 70 36 74 53Z" fill="var(--color-accent)" />
              <rect x="18" y="47" width="60" height="11" rx="5.5" fill="var(--color-text)" />
              <circle cx="87" cy="33" r="7" fill="var(--color-text)" />
            </g>
          )}
        </g>
      </svg>
    </button>
  );
}
