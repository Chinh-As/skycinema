import { useRef, useState, type FormEvent } from 'react';
import { Outlet, useNavigate, useOutletContext } from 'react-router-dom';
import { Button } from '../../../components/ui/button';
import { Field } from '../../../components/ui/field';
import { Input } from '../../../components/ui/input';
import { createCoreCinemaApi, type CinemaAdminApi } from '../api/cinemas-api';
import { previewCinemaApi } from '../api/cinemas-preview';

type CinemaAdminContext = {
  api: CinemaAdminApi;
  sampleData: boolean;
  queryKey: readonly ['admin', 'cinemas', number];
};

type CoreSession = { api: CinemaAdminApi; id: number };
let currentCoreSession: CoreSession | null = null;
let nextSessionId = 1;

export function useCinemaAdmin() {
  return useOutletContext<CinemaAdminContext>();
}

export default function CinemaAdminLayout() {
  const [session, setSession] = useState(currentCoreSession);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string>();
  const tokenInput = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  function changeSession(value: CoreSession | null) {
    currentCoreSession = value;
    setSession(value);
    setError(undefined);
    void navigate('/admin/cinemas');
  }

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = tokenInput.current?.value.trim() ?? '';
    if (!token) {
      setError('Nhập token quản trị Core.');
      return;
    }
    setError(undefined);
    setConnecting(true);
    const api = createCoreCinemaApi(token);
    try {
      await api.listCinemas(1);
      if (!tokenInput.current) return;
      tokenInput.current.value = '';
      changeSession({ api, id: nextSessionId++ });
    } catch (error) {
      setError(
        error instanceof Error ? error.message : 'Không thể kết nối Core.',
      );
    } finally {
      setConnecting(false);
    }
  }

  const context: CinemaAdminContext = {
    api: session?.api ?? previewCinemaApi,
    sampleData: session === null,
    queryKey: ['admin', 'cinemas', session?.id ?? 0],
  };

  return (
    <div className="grid min-w-0 gap-6">
      <Outlet context={context} />
      {import.meta.env.DEV && (
        <details className="rounded-panel border border-border bg-card p-4 shadow-panel">
          <summary className="cursor-pointer font-semibold">
            Nguồn dữ liệu · {session ? 'Core' : 'Xem trước'}
          </summary>
          {session ? (
            <Button
              type="button"
              variant="secondary"
              className="mt-3"
              onClick={() => changeSession(null)}
            >
              Chuyển sang dữ liệu mẫu
            </Button>
          ) : (
            <form
              className="mt-3 grid max-w-sm gap-3"
              onSubmit={connect}
              noValidate
            >
              <Field label="Token quản trị Core" error={error} required>
                {(control) => (
                  <Input
                    {...control}
                    ref={tokenInput}
                    type="password"
                    autoComplete="off"
                    required
                  />
                )}
              </Field>
              <Button
                type="submit"
                className="justify-self-start"
                loading={connecting}
              >
                Kết nối Core
              </Button>
            </form>
          )}
        </details>
      )}
    </div>
  );
}
