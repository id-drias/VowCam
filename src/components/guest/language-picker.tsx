'use client';

import { LOCALE_NAMES, LOCALES, type Locale } from '@/i18n/locales';

/** Each language is written in itself, so people can find theirs whatever is on screen now. */
export function LanguagePicker({ label, value, onChange }: { label: string; value: Locale; onChange: (locale: Locale) => void }) {
  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as Locale)}
        className="min-h-11 rounded-card border-2 border-current bg-transparent px-2.5 font-semibold [&>option]:text-ink"
      >
        {LOCALES.map((locale) => (
          <option key={locale} value={locale}>
            {LOCALE_NAMES[locale]}
          </option>
        ))}
      </select>
    </label>
  );
}
