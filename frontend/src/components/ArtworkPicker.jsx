import React from 'react';
import { useModalNav } from '../hooks/useModalNav.js';

// A horizontal, TV-friendly row of candidate covers for one game, fetched
// from SteamGridDB — pick one with d-pad/stick + A, mouse click, or Enter.
// A "Browse file…" tile always sits at the end so manually picking a local
// image file (the old default behavior) is still one step away, not gone.
export default function ArtworkPicker({
  game,
  options,       // null while loading, [] if none found, otherwise [{ id, url }]
  error,
  onChoose,      // (url) => void
  onBrowseFile,  // () => void
  onClose,
  onControllerInput,
}) {
  const loading = options === null;
  const itemCount = loading ? 0 : options.length + 1; // +1 for the "Browse file…" tile
  const browseIndex = loading ? -1 : options.length;

  const [index] = useModalNav({
    itemCount,
    orientation: 'horizontal',
    initialIndex: 0,
    onActivate: (i) => (i === browseIndex ? onBrowseFile() : onChoose(options[i].url)),
    onCancel: onClose,
    onControllerInput,
  });

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/70" onClick={onClose}>
      <div
        className="w-[min(90vw,56rem)] max-h-[calc(100%-3rem)] rounded-xl bg-panel-raised border border-white/10 p-6 shadow-xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-display text-lg font-bold text-ink mb-1">Choose a cover</h3>
        <p className="font-body text-sm text-muted mb-5 truncate">{game?.name}</p>

        {loading && (
          <div className="flex-1 flex items-center justify-center py-12">
            <p className="font-body text-sm text-muted animate-pulse">Searching for covers…</p>
          </div>
        )}

        {!loading && (
          <div className="flex gap-4 overflow-x-auto pb-2 -mx-1 px-1">
            {error && options.length === 0 && (
              <p className="font-body text-sm text-muted py-12 flex-shrink-0">{error}</p>
            )}

            {options.map((opt, i) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChoose(opt.url)}
                className={[
                  'relative flex-shrink-0 w-36 aspect-[3/4] rounded-lg overflow-hidden transition-transform duration-150',
                  index === i ? 'scale-105 shadow-focus z-10' : 'shadow-md shadow-black/40 hover:scale-105',
                ].join(' ')}
              >
                <img src={opt.url} alt="" className="w-full h-full object-cover" draggable={false} />
              </button>
            ))}

            <button
              type="button"
              onClick={onBrowseFile}
              className={[
                'relative flex-shrink-0 w-36 aspect-[3/4] rounded-lg border-2 border-dashed flex flex-col items-center justify-center gap-2 transition-colors',
                index === browseIndex ? 'border-accent text-ink shadow-focus' : 'border-white/15 text-muted hover:border-accent hover:text-ink',
              ].join(' ')}
            >
              <span className="text-2xl" aria-hidden>🖼</span>
              <span className="font-body text-xs px-2 text-center">Browse file…</span>
            </button>
          </div>
        )}

        <div className="flex justify-end pt-5">
          <button
            onClick={onClose}
            className="text-sm font-body font-semibold px-4 py-2 rounded-lg border border-white/10 text-muted hover:border-accent hover:text-ink transition-colors"
          >
            Cancel
          </button>
        </div>

        <p className="font-body text-[11px] text-muted mt-4 text-center">
          ←/→ choose · A/Enter select · B/Esc cancel
        </p>
      </div>
    </div>
  );
}
