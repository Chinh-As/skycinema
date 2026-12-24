import { Clapperboard } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../../../components/ui/button';
import { Dialog } from '../../../components/ui/dialog';
import type { Movie } from '../types';

const YOUTUBE_ID =
  /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/;

export function youtubeEmbedUrl(url: string) {
  const id = url.match(YOUTUBE_ID)?.[1];
  return id ? `https://www.youtube-nocookie.com/embed/${id}?rel=0` : null;
}

function TrailerPlayer({ url, title }: { url: string; title: string }) {
  const embedUrl = youtubeEmbedUrl(url);
  if (embedUrl) {
    return (
      <iframe
        src={embedUrl}
        title={`Trailer phim ${title}`}
        allow="encrypted-media; picture-in-picture; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
        className="size-full"
      />
    );
  }
  return (
    // eslint-disable-next-line jsx-a11y/media-has-caption
    <video src={url} controls preload="metadata" className="size-full">
      Trình duyệt của bạn không phát được video này.
    </video>
  );
}

type TrailerDialogProps = {
  movie: Pick<Movie, 'id' | 'title' | 'trailerUrl'> | null;
  open: boolean;
  onClose: () => void;
};

export function TrailerDialog({ movie, open, onClose }: TrailerDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={movie ? `Trailer · ${movie.title}` : 'Trailer'}
      className="w-[min(calc(100vw-2rem),56rem)]"
      footer={
        movie && (
          <Button asChild variant="secondary">
            <Link to={`/movies/${movie.id}`} onClick={onClose}>
              Xem chi tiết phim
            </Link>
          </Button>
        )
      }
    >
      <div className="aspect-video overflow-hidden rounded-control bg-navy">
        {open && movie?.trailerUrl ? (
          <TrailerPlayer url={movie.trailerUrl} title={movie.title} />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-3 bg-muted px-6 text-center">
            <Clapperboard
              aria-hidden="true"
              className="size-10 text-accent-foreground"
            />
            <p className="font-display text-2xl text-foreground">
              Trailer đang được cập nhật
            </p>
            <p className="max-w-sm text-sm text-muted-foreground">
              Bạn vẫn có thể xem nội dung và lịch chiếu ở trang chi tiết phim.
            </p>
          </div>
        )}
      </div>
    </Dialog>
  );
}
