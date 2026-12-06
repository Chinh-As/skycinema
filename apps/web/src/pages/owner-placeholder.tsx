import { ArrowLeft, Construction, Home } from 'lucide-react';
import { Link, useMatches, useNavigate } from 'react-router-dom';
import { getHandle } from '../app/route-handle';
import { OWNERS } from '../app/route-owners';
import { AdminPageHeader } from '../components/admin/admin-page-header';
import { SkyBand } from '../components/sky/sky-band';
import { Button } from '../components/ui/button';

function canGoBack() {
  const state = window.history.state as { idx?: number } | null;
  return (state?.idx ?? 0) > 0;
}

export default function OwnerPlaceholder() {
  const matches = useMatches();
  const navigate = useNavigate();
  const placeholder = getHandle(matches.at(-1))?.placeholder;

  if (!placeholder) return null;

  const owner = OWNERS[placeholder.owner];
  const isAdmin = placeholder.area === 'admin';

  const body = (
    <div className="grid max-w-2xl gap-5 rounded-panel border border-border bg-card p-6 shadow-panel">
      <p className="flex items-center gap-3 text-base font-semibold text-foreground">
        <Construction
          aria-hidden="true"
          className="size-5 text-accent-foreground"
        />
        Phần của {owner.name} ({owner.member}), đang phát triển
      </p>
      {placeholder.note && (
        <p className="text-sm text-muted-foreground">{placeholder.note}</p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          onClick={() =>
            canGoBack() ? navigate(-1) : navigate(isAdmin ? '/admin' : '/')
          }
        >
          <ArrowLeft aria-hidden="true" />
          Quay lại
        </Button>
        <Button asChild variant="ghost">
          <Link to="/">
            <Home aria-hidden="true" />
            Về trang chủ
          </Link>
        </Button>
      </div>
    </div>
  );

  return (
    <>
      <title>{`${placeholder.title} · SkyCinema`}</title>
      {isAdmin ? (
        <div className="grid gap-6">
          <AdminPageHeader title={placeholder.title} sampleData={false} />
          {body}
        </div>
      ) : (
        <>
          <SkyBand title={placeholder.title} />
          <div className="page-container py-10">{body}</div>
        </>
      )}
    </>
  );
}
