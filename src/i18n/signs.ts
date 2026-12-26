import type { Locale } from './locales';

interface SignDetails {
  shots: number | null;
  /** Guests may also add pictures they already have. */
  uploads: boolean;
  /** When the gallery opens, or null if photos show right away. */
  develops: { day: string; time: string } | null;
}

export interface SignWords {
  /** For the square cards. The line breaks are printed. */
  invite: string;
  message: string;
  /** One instruction per line. */
  steps: (details: SignDetails) => string;
  code: string;
}

const lines = (...steps: string[]) => steps.join('\n');

/** Starting text for printed signs. Hosts can rewrite all of it. */
export const SIGN_WORDS: Record<Locale, SignWords> = {
  en: {
    invite: lines('Tonight, you’re', 'the photographer.', 'Scan, then shoot.'),
    message: 'Be our photographer tonight',
    steps: ({ shots, uploads, develops }) =>
      lines(
        'Point your phone at the code',
        uploads
          ? 'Take photos or add your own, no app needed'
          : shots
            ? `Take your ${shots} shots, no app needed`
            : 'Take as many photos as you like, no app needed',
        develops ? `The photos develop ${develops.day} at ${develops.time}` : 'Everyone sees the photos right away',
      ),
    code: 'Code',
  },
  fr: {
    invite: lines('Ce soir, c’est vous', 'le photographe.', 'Scannez, déclenchez.'),
    message: 'Soyez nos photographes ce soir',
    steps: ({ shots, uploads, develops }) =>
      lines(
        'Visez le code avec votre téléphone',
        uploads
          ? 'Prenez des photos ou ajoutez les vôtres, sans application'
          : shots
            ? `Prenez vos ${shots} photos, sans application`
            : 'Prenez autant de photos que vous voulez, sans application',
        develops ? `Les photos se développent ${develops.day} à ${develops.time}` : 'Tout le monde voit les photos aussitôt',
      ),
    code: 'Code',
  },
  es: {
    invite: lines('Esta noche, las fotos', 'las haces tú.', 'Escanea y dispara.'),
    message: 'Esta noche los fotógrafos sois vosotros',
    steps: ({ shots, uploads, develops }) =>
      lines(
        'Apunta al código con el teléfono',
        uploads
          ? 'Haz fotos o añade las tuyas, sin instalar nada'
          : shots
            ? `Haz tus ${shots} fotos, sin instalar nada`
            : 'Haz todas las fotos que quieras, sin instalar nada',
        develops
          ? `Las fotos se revelan el ${develops.day.replace(',', '')} a ${/^0?1:/.test(develops.time) ? 'la' : 'las'} ${develops.time}`
          : 'Todos ven las fotos al momento',
      ),
    code: 'Código',
  },
  ar: {
    invite: lines('الليلة أنتم', 'المصوّرون.', 'امسحوا الرمز وصوّروا.'),
    message: 'كونوا مصوّري هذه الليلة',
    steps: ({ shots, uploads, develops }) =>
      lines(
        'وجّه هاتفك نحو الرمز',
        uploads
          ? 'التقط صورًا أو أضف صورك دون تطبيق'
          : shots
            ? `التقط صورك وعددها ${shots} دون تطبيق`
            : 'التقط ما تشاء من الصور دون تطبيق',
        develops ? `تظهر الصور يوم ${develops.day.replace('،', '')} الساعة ${develops.time}` : 'يرى الجميع الصور فورًا',
      ),
    code: 'الرمز',
  },
};
