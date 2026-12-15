'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { normalizeLocationName } from '@/lib/normalize';
import type { LocationDTO } from '@/lib/types';

interface CampComboboxProps {
  locations: LocationDTO[];
  selectedId: string;
  newCampName: string;
  allowCreate?: boolean;
  includeWarehouse?: boolean;
  excludeId?: string;
  placeholder?: string;
  onChange: (selection: { locationId: string; newCampName: string }) => void;
}

export default function CampCombobox({
  locations,
  selectedId,
  newCampName,
  allowCreate = false,
  includeWarehouse = false,
  excludeId,
  placeholder = 'Search or type camp name...',
  onChange,
}: CampComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);

  const candidates = useMemo(() => {
    return locations.filter((loc) => {
      if (loc.status !== 'ACTIVE') return false;
      if (excludeId && loc.id === excludeId) return false;
      if (loc.type === 'CAMP') return true;
      if (includeWarehouse && loc.type === 'WAREHOUSE') return true;
      return false;
    });
  }, [locations, includeWarehouse, excludeId]);

  const selectedLocation = useMemo(
    () => candidates.find((c) => c.id === selectedId) || null,
    [candidates, selectedId]
  );

  useEffect(() => {
    if (selectedLocation) {
      setQuery(selectedLocation.name);
    } else if (newCampName) {
      setQuery(newCampName);
    } else if (!open) {
      setQuery('');
    }
  }, [selectedLocation, newCampName, open]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const trimmed = query.trim();
  const normalizedQuery = normalizeLocationName(trimmed);

  const filtered = useMemo(() => {
    if (!trimmed) return candidates.slice(0, 40);
    const qLower = trimmed.toLowerCase();
    return candidates
      .filter(
        (c) =>
          c.name.toLowerCase().includes(qLower) ||
          normalizeLocationName(c.name).includes(normalizedQuery)
      )
      .slice(0, 40);
  }, [candidates, trimmed, normalizedQuery]);

  const exactMatch = useMemo(() => {
    if (!trimmed) return true;
    return locations.some((l) => normalizeLocationName(l.name) === normalizedQuery);
  }, [locations, trimmed, normalizedQuery]);

  return (
    <div className="combobox-wrap" ref={wrapRef}>
      <input
        type="text"
        className="form-input"
        placeholder={placeholder}
        value={query}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          const val = e.target.value;
          setQuery(val);
          setOpen(true);
          const norm = normalizeLocationName(val);
          const matched = norm
            ? candidates.find((c) => normalizeLocationName(c.name) === norm)
            : undefined;
          if (matched) {
            onChange({ locationId: matched.id, newCampName: '' });
          } else {
            onChange({
              locationId: '',
              newCampName: allowCreate ? val.trim() : '',
            });
          }
        }}
      />
      {open && (
        <div className="combobox-menu">
          {filtered.map((loc) => (
            <button
              key={loc.id}
              type="button"
              className="combobox-option"
              onClick={() => {
                setQuery(loc.name);
                onChange({ locationId: loc.id, newCampName: '' });
                setOpen(false);
              }}
            >
              <span>{loc.name}</span>
              <span className="text-meta" style={{ fontSize: 11 }}>
                {loc.type === 'WAREHOUSE' ? 'Warehouse' : `${loc.counts?.total ?? 0} units`}
              </span>
            </button>
          ))}

          {allowCreate && trimmed.length >= 2 && !exactMatch && (
            <button
              type="button"
              className="combobox-option combobox-create"
              onClick={() => {
                setQuery(trimmed);
                onChange({ locationId: '', newCampName: trimmed });
                setOpen(false);
              }}
            >
              <span>+ Create new camp &ldquo;{trimmed}&rdquo;</span>
              <span style={{ fontSize: 11 }}>Auto-create</span>
            </button>
          )}

          {filtered.length === 0 && (!allowCreate || trimmed.length < 2) && (
            <div style={{ padding: '10px 12px', fontSize: 12, color: 'var(--text-meta)' }}>
              No matching camps found.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
