import { useEffect, useRef, useState } from 'react';

import { useAppI18n } from '@/i18n/useAppI18n';

import type { HostTable } from './runtime.ts';
import type { StageChoice } from './stage.ts';

const PLATE = 'pointer-events-auto rounded-xl border border-white/20 bg-black/75 text-base text-white shadow-lg';

/** What the page draws over the table of any game: the hint, the buttons and the panel. Everywhere else the scene gets the touch. */
export function TableControls({ table, title, onChoose, onLeave }: {
  table: HostTable;
  title: string;
  onChoose: (id: string) => void;
  onLeave: () => void;
}) {
  const { t } = useAppI18n();
  const show = table.ready ? table.show : undefined;
  const hint = show ? show.status : t('gameHost.tableLoading', { title });
  const panel = show?.panel;
  const pictures = usePictures(table.model, show?.choices);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelTitle = panel?.title;
  useEffect(() => {
    if (!panelTitle) return;
    panelRef.current?.focus();
    // The buttons that had the focus are gone with the panel, and then the scene takes it back.
    return () => (document.activeElement as HTMLElement | null)?.blur();
  }, [panelTitle]);

  const choices = show && show.choices.length > 0 && (
    <div className="flex flex-wrap justify-center gap-2" data-testid="table-choices">
      {show.choices.map(({ id, label, strong, pieces }) => (
        <button
          key={id}
          className={`pointer-events-auto flex min-h-11 min-w-11 items-center gap-1.5 rounded-xl border px-4 text-base font-semibold shadow-lg ${strong
            ? 'border-amber-100 bg-amber-300 text-black hover:bg-amber-200' : 'border-white/25 bg-black/75 text-white hover:bg-neutral-800'}`}
          onClick={() => onChoose(id)}
          type="button"
        >
          {label}
          {pieces?.map((piece, at) => pictures[piece] && <img key={at} alt="" className="h-8" src={pictures[piece]} />)}
        </button>
      ))}
    </div>
  );

  return (
    <>
      <div
        className="absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-3"
        style={{ paddingLeft: 'var(--mobile-control-side)', paddingRight: 'var(--mobile-action-side)', paddingTop: 'var(--mobile-overlay-top)' }}
      >
        <p className={`${PLATE} min-w-0 px-3 py-2 leading-5 [overflow-wrap:anywhere] empty:hidden`} data-testid="table-status" role="status">
          {/* The padding of the plate would show a piece of the fifth line. */}
          {hint && <span className="line-clamp-4">{hint}</span>}
        </p>
        <button className={`${PLATE} ml-auto min-h-11 shrink-0 px-4 hover:bg-neutral-800`} onClick={onLeave} type="button">{t('gameHost.leaveTable')}</button>
      </div>
      {panel ? (
        <div
          className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-black/50 px-4"
          style={{ paddingTop: 'calc(var(--mobile-overlay-top) + 4rem)', paddingBottom: 'var(--mobile-overlay-bottom)' }}
        >
          <div
            ref={panelRef}
            aria-label={panel.title}
            className="flex max-h-full w-full max-w-lg flex-col gap-4 rounded-2xl border border-white/15 bg-neutral-900 p-5 outline-none"
            data-testid="table-panel"
            role="group"
            tabIndex={-1}
          >
            <h2 className="text-lg font-semibold">{panel.title}</h2>
            <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain">
              {panel.text && <p className="whitespace-pre-line text-base leading-7 text-white/85 [overflow-wrap:anywhere]">{panel.text}</p>}
              {panel.table && (
                <table className="w-full text-base">
                  <tbody>
                    {panel.table.map((cells, row) => (
                      <tr key={row} className="border-b border-white/10 first:text-white/60">
                        {cells.map((cell, at) => <td key={at} className="py-2 pr-2 text-right tabular-nums first:text-left">{cell}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            {choices}
          </div>
        </div>
      ) : choices && (
        // Right above the hand. The scene draws it in the lowest quarter, but on a low screen two rows of tiles 44 points wide need more.
        <div
          className="absolute inset-x-0 px-3"
          style={{ bottom: show.objects.some((object) => 'hand' in object) ? 'calc(max(25%, var(--mobile-safe-bottom) + 8.25rem) + 0.5rem)' : 'var(--mobile-overlay-bottom)' }}
        >
          {choices}
        </div>
      )}
    </>
  );
}

/** A button without its pictures still has its label, so a failure needs no notice. */
function usePictures(model: ArrayBuffer, choices: StageChoice[] | undefined): Record<string, string> {
  const [pictures, setPictures] = useState<Record<string, string>>({});
  const missing = [...new Set(choices?.flatMap(({ pieces = [] }) => pieces))].filter((piece) => !(piece in pictures)).join('\n');
  useEffect(() => {
    if (!missing) return;
    let current = true;
    const pieces = missing.split('\n');
    void import('./pieces.ts').then(({ drawPieces }) => drawPieces(model, pieces)).catch((error: unknown) => {
      console.warn('[game-host] No pictures of the pieces:', error);
      return {};
    }).then((drawn) => {
      if (current) setPictures((known) => ({ ...known, ...Object.fromEntries(pieces.map((piece) => [piece, ''])), ...drawn }));
    });
    return () => { current = false; };
  }, [missing, model]);
  return pictures;
}
