'use client';

import { useMemo } from 'react';
import { useBrowserFact } from '@/client/use-browser-fact';
import { Field, inputClass } from '@/components/ui/field';

let known: string | undefined;
/** One text rather than a list, so that asking twice gives the same answer. */
const allZones = () => (known ??= Intl.supportedValuesOf('timeZone').join('|'));

/** "America/Argentina/Salta" as "Salta (America, Argentina)": people type the first letters of their city. */
function label(zone: string): string {
  const parts = zone.replaceAll('_', ' ').split('/');
  const city = parts.pop()!;
  return parts.length > 0 ? `${city} (${parts.join(', ')})` : city;
}

export function TimeZoneField({ value, onChange, error }: { value: string; onChange: (zone: string) => void; error?: string }) {
  const zones = useBrowserFact(allZones, '');
  const options = useMemo(
    () => [...new Set([value, ...zones.split('|').filter(Boolean)])].map((zone) => ({ zone, label: label(zone) })).sort((a, b) => a.label.localeCompare(b.label, 'en')),
    [value, zones],
  );
  return (
    <Field label="Time zone" htmlFor="timezone" error={error} hint="The clock where the party is. Change it if you are getting married somewhere else." className="max-w-xs">
      <select id="timezone" name="timezone" value={value} onChange={(event) => onChange(event.target.value)} className={inputClass} aria-describedby="timezone-note">
        {options.map((option) => (
          <option key={option.zone} value={option.zone}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}
