import React, { useState } from 'react';
import { useModalNav } from '../hooks/useModalNav.js';

function formatSize(bytes) {
  if (!bytes) return '';
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) return `${mb.toFixed(0)} MB`;
  return `${(mb / 1024).toFixed(1)} GB`;
}

// Review step for the "scan a folder for games" flow. Nothing found by the
// scan is added to the library until the person explicitly checks it here
// and hits Import — the scan itself only ever reads folder/file names.
export default function ExeScanResults({ folder, candidates, onConfirm, onClose, onControllerInput }) {
  const [rows, setRows] = useState(() => candidates.map((c) => ({ ...c, checked: true })));

  // Not roving-focus navigable yet (checklist leans on mouse/touch for
  // now), but B/Escape closing it from a controller is table stakes.
  useModalNav({ itemCount: 1, onActivate: () => {}, onCancel: onClose, onControllerInput });

  const checkedCount = rows.filter((r) => r.checked).length;
  const allChecked = checkedCount === rows.length;

  const toggleAll = () => setRows((cur) => cur.map((r) => ({ ...r, checked: !allChecked })));
  const toggleOne = (path) => setRows((cur) => cur.map((r) => (r.path === path ? { ...r, checked: !r.checked } : r)));
  const renameOne = (path, name) => setRows((cur) => cur.map((r) => (r.path === path ? { ...r, name } : r)));

  const handleImport = () => {
    const selections = rows.filter((r) => r.checked).map((r) => ({ path: r.path, name: r.name }));
    onConfirm(selections);
  };

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div
        className="w-[36rem] max-h-[calc(100vh-4rem)] flex flex-col rounded-xl bg-panel-raised border border-white/10 p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-display text-lg font-bold text-ink mb-1">Found {rows.length} possible game{rows.length === 1 ? '' : 's'}</h3>
        <p className="font-body text-sm text-muted mb-3 truncate">
          In <span className="text-ink">{folder}</span> — check off which ones to add. Nothing is imported until you hit Import.
        </p>

        <button
          type="button"
          onClick={toggleAll}
          className="self-start text-xs font-body font-semibold text-accent hover:text-accent-soft mb-2"
        >
          {allChecked ? 'Deselect all' : 'Select all'}
        </button>

        <div className="flex-1 overflow-y-auto space-y-1.5 -mx-2 px-2">
          {rows.map((row) => (
            <label
              key={row.path}
              className="flex items-start gap-3 px-2 py-2 rounded-lg hover:bg-void/40 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={row.checked}
                onChange={() => toggleOne(row.path)}
                className="mt-2 w-4 h-4 accent-accent flex-shrink-0"
              />
              <div className="flex-1 min-w-0">
                <input
                  type="text"
                  value={row.name}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => renameOne(row.path, e.target.value)}
                  className="w-full px-2 py-1 rounded-md bg-void border border-white/10 text-ink text-sm font-body focus:outline-none focus:border-accent"
                />
                <p className="font-body text-xs text-muted truncate mt-1">{row.path}</p>
              </div>
              <span className="font-mono text-xs text-muted flex-shrink-0 mt-2">{formatSize(row.size)}</span>
            </label>
          ))}
        </div>

        <div className="flex justify-end gap-3 mt-4 pt-3 border-t border-white/10">
          <button
            onClick={onClose}
            className="text-sm font-body px-4 py-2 rounded-lg border border-white/10 hover:border-accent transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleImport}
            disabled={checkedCount === 0}
            className="text-sm font-body font-semibold px-4 py-2 rounded-lg bg-accent text-black hover:bg-accent-soft transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Import {checkedCount || ''} game{checkedCount === 1 ? '' : 's'}
          </button>
        </div>
      </div>
    </div>
  );
}
