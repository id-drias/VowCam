import type { ReactNode } from 'react';
import type { TermsBlock, TermsSection } from '@/lib/terms';
import { SupportLink } from './legal';

/** Paragraphs and lists of a legal text, with the support address as a link. */
export const legalText = (sections: TermsSection[]): { heading: string; body: ReactNode }[] =>
  sections.map(({ heading, body }) => ({ heading, body: body.map((block, index) => <Block key={index} block={block} />) }));

function Block({ block }: { block: TermsBlock }) {
  if (typeof block === 'string') return <p>{withSupportLink(block)}</p>;
  return (
    <ul>
      {block.map((line) => (
        <li key={line}>{withSupportLink(line)}</li>
      ))}
    </ul>
  );
}

function withSupportLink(text: string): ReactNode {
  return text.split('{support}').flatMap((part, index) => (index === 0 ? [part] : [<SupportLink key={index} />, part]));
}
