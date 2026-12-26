import type { AssistantLanguage } from '@skycinema/contracts';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import { voiceOf } from './assistant-voice';
import type { CostQuote } from './types';

type QuoteCardProps = {
  quote: CostQuote;
  language: AssistantLanguage;
  onNavigate: () => void;
};

export function QuoteCard({ quote, language, onNavigate }: QuoteCardProps) {
  const { say } = voiceOf(language);
  return (
    <article className="grid gap-3 rounded-2xl border border-border bg-accent/45 p-3.5 text-foreground">
      <div>
        <h3 className="font-display text-xl leading-7 font-bold">
          {quote.title}
        </h3>
        <p className="text-sm leading-5">{quote.subtitle}</p>
      </div>
      <dl className="grid gap-1.5 text-[15px] leading-6">
        {quote.lines.map((line) => (
          <div key={line.label} className="flex justify-between gap-4">
            <dt>{line.label}</dt>
            <dd className="shrink-0 tabular-nums">{line.amount}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 border-t border-field pt-2 text-base font-bold">
          <dt>{say('Tổng dự kiến', 'Estimated total')}</dt>
          <dd className="shrink-0 tabular-nums">{quote.total}</dd>
        </div>
      </dl>
      {!quote.isOpen && (
        <Button asChild className="w-full rounded-full">
          <Link to={quote.to} onClick={onNavigate}>
            {say('Chọn ghế suất này', 'Choose seats')}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      )}
    </article>
  );
}
