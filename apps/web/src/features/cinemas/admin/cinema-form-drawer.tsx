import {
  createCinemaRoomSchema,
  createCinemaSchema,
  type Cinema,
  type CinemaRoom,
  type CreateCinema,
  type CreateCinemaRoom,
} from '@skycinema/contracts';
import { Link } from 'react-router';
import { useId } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '../../../components/ui/button';
import { Drawer } from '../../../components/ui/drawer';
import { Field } from '../../../components/ui/field';
import { Input, Textarea } from '../../../components/ui/input';

export type CinemaFormInput = CreateCinema | CreateCinemaRoom;

type Props = {
  open: boolean;
  roomMode: boolean;
  record: Cinema | CinemaRoom | null;
  onClose: () => void;
  onSave: (input: CinemaFormInput) => Promise<void>;
};

type FormFields = {
  code: string;
  name: string;
  isActive: boolean;
  address?: string;
};
const validationMessages = {
  code: 'Nhập mã tối đa 32 ký tự, gồm chữ in hoa, số và dấu gạch ngang giữa các nhóm.',
  name: 'Nhập tên từ 1 đến 120 ký tự.',
  address: 'Nhập địa chỉ từ 1 đến 255 ký tự.',
} as const;

export function CinemaFormDrawer({
  open,
  roomMode,
  record,
  onClose,
  onSave,
}: Props) {
  const formId = useId();
  const entity = roomMode ? 'phòng' : 'rạp';
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormFields>({
    defaultValues: {
      code: record?.code ?? '',
      name: record?.name ?? '',
      isActive: record?.isActive ?? true,
      ...(roomMode
        ? {}
        : { address: record && 'address' in record ? record.address : '' }),
    },
  });

  async function save(fields: FormFields) {
    const parsed = (
      roomMode ? createCinemaRoomSchema : createCinemaSchema
    ).safeParse(fields);
    if (!parsed.success) {
      let firstField = true;
      for (const issue of parsed.error.issues) {
        const name = issue.path[0];
        if (name === 'code' || name === 'name' || name === 'address') {
          setError(
            name,
            { message: validationMessages[name] },
            { shouldFocus: firstField },
          );
          firstField = false;
        }
      }
      return;
    }
    try {
      await onSave(parsed.data);
      onClose();
    } catch (error) {
      setError('root', {
        message:
          error instanceof Error ? error.message : `Chưa lưu được ${entity}.`,
      });
    }
  }

  const close = () => {
    if (!isSubmitting) onClose();
  };

  return (
    <Drawer
      open={open}
      onClose={close}
      title={record ? `Sửa ${entity}` : `Thêm ${entity}`}
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            onClick={close}
            disabled={isSubmitting}
          >
            Hủy
          </Button>
          <Button type="submit" form={formId} loading={isSubmitting}>
            {record ? 'Lưu thay đổi' : `Thêm ${entity}`}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="grid gap-4"
        noValidate
        onSubmit={handleSubmit(save)}
      >
        <Field
          label={`Mã ${entity}`}
          hint="Dùng chữ in hoa, số và dấu gạch ngang."
          error={errors.code?.message}
          required
        >
          {(control) => (
            <Input
              {...control}
              {...register('code')}
              spellCheck={false}
              required
            />
          )}
        </Field>
        <Field label={`Tên ${entity}`} error={errors.name?.message} required>
          {(control) => <Input {...control} {...register('name')} required />}
        </Field>
        {!roomMode && (
          <Field label="Địa chỉ" error={errors.address?.message} required>
            {(control) => (
              <Textarea {...control} {...register('address')} required />
            )}
          </Field>
        )}
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            {...register('isActive')}
          />
          Đang hoạt động
        </label>
        {roomMode && record && 'cinemaId' in record && (
          <Link
            className="font-semibold text-primary underline underline-offset-4"
            to={
              '/admin/rooms/' + record.id + '/seats?cinemaId=' + record.cinemaId
            }
          >
            Chỉnh sức chứa và trạng thái ghế trên sơ đồ
          </Link>
        )}
        {errors.root?.message && (
          <p role="alert" className="text-sm text-destructive">
            {errors.root.message}
          </p>
        )}
      </form>
    </Drawer>
  );
}
