import { Share2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../../components/ui/button';
import { Dialog } from '../../../components/ui/dialog';
import { Field } from '../../../components/ui/field';
import { Input } from '../../../components/ui/input';
import { useToast } from '../../../components/ui/toast-context';
import type { MovieDetail } from '../types';

function canOpenShareSheet() {
  return (
    typeof navigator.share === 'function' &&
    window.matchMedia('(pointer: coarse)').matches
  );
}

export function ShareButton({
  movie,
  className,
}: {
  movie: Pick<MovieDetail, 'id' | 'title'>;
  className?: string;
}) {
  const { toast } = useToast();
  const [manualOpen, setManualOpen] = useState(false);
  const url = `${window.location.origin}/share/movies/${movie.id}`;

  async function share() {
    if (canOpenShareSheet()) {
      try {
        await navigator.share({ title: movie.title, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast({
        variant: 'success',
        title: 'Đã chép link',
        description: 'Bạn dán vào tin nhắn hoặc bài đăng để chia sẻ phim.',
      });
    } catch {
      setManualOpen(true);
    }
  }

  return (
    <>
      <Button
        size="lg"
        variant="secondary"
        onClick={() => void share()}
        className={className}
      >
        <Share2 aria-hidden="true" />
        Chia sẻ
      </Button>
      <Dialog
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        title="Chia sẻ phim"
        description="Trình duyệt chưa cho phép chép tự động. Bạn chép link bên dưới nhé."
      >
        <Field label="Link chia sẻ">
          {(control) => (
            <Input
              {...control}
              readOnly
              value={url}
              onFocus={(event) => event.currentTarget.select()}
            />
          )}
        </Field>
      </Dialog>
    </>
  );
}
