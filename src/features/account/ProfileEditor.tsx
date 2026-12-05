import { supabase } from '@/shared/config/supabase';
import { Button, Input, Modal, toast } from '@/shared/ui';
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { FaCamera, FaCloudArrowUp } from 'react-icons/fa6';
import { AccountAvatar } from './AccountAvatar';
import { useAccount } from './useAccount';
import { useUserProfile } from './useUserProfile';

const avatarTypes = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
]);

export function ProfileEditor() {
  const user = useAccount();
  const { profile } = useUserProfile();
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [avatar, setAvatar] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!profile) return;
    const timer = window.setTimeout(() => {
      setDisplayName(profile.displayName);
      setUsername(profile.username);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [profile]);

  if (!user || !supabase || !profile) return null;
  const client = supabase;

  const selectAvatar = (file?: File) => {
    if (!file) return;
    if (!avatarTypes.has(file.type) || file.size > 5 * 1024 * 1024) {
      toast.error('Разрешены JPG, PNG, WEBP или GIF размером до 5 МБ.');
      return;
    }
    setAvatar(file);
  };

  const dropAvatar = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setDragging(false);
    selectAvatar(event.dataTransfer.files[0]);
  };

  const close = () => {
    if (busy) return;
    setOpen(false);
    setAvatar(null);
    setDragging(false);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const normalizedUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(normalizedUsername)) {
      toast.error('Логин: 3–30 латинских букв, цифр или _.');
      return;
    }
    if (displayName.trim().length < 2) {
      toast.error('Имя должно содержать минимум 2 символа.');
      return;
    }
    setBusy(true);
    try {
      let avatarPath = profile.avatarPath;
      if (avatar) {
        const extension = avatarTypes.get(avatar.type);
        if (!extension || avatar.size > 5 * 1024 * 1024) {
          throw new Error('Разрешены JPG, PNG, WEBP или GIF размером до 5 МБ.');
        }
        const nextPath = `${user.id}/avatar.${extension}`;
        const uploaded = await client.storage
          .from('profile-avatars')
          .upload(nextPath, avatar, { upsert: true, contentType: avatar.type });
        if (uploaded.error) throw uploaded.error;
        if (avatarPath && avatarPath !== nextPath) {
          await client.storage.from('profile-avatars').remove([avatarPath]);
        }
        avatarPath = nextPath;
      }
      const updated = await client
        .from('user_profiles')
        .update({
          username: normalizedUsername,
          display_name: displayName.trim(),
          avatar_path: avatarPath,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', user.id);
      if (updated.error) {
        if (updated.error.code === '23505') throw new Error('Этот логин уже занят.');
        throw updated.error;
      }
      setAvatar(null);
      window.dispatchEvent(new Event('account-profile-updated'));
      toast.success('Профиль обновлён.');
      setOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось обновить профиль.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="secondary" icon={<FaCamera />} onClick={() => setOpen(true)}>
        Редактировать профиль
      </Button>
      <Modal open={open} onClose={close} title="Редактировать профиль" size="md">
        <form className="grid gap-4" onSubmit={submit}>
          <input
            ref={fileInput}
            hidden
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={(event) => selectAvatar(event.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            onDragEnter={() => setDragging(true)}
            onDragLeave={() => setDragging(false)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={dropAvatar}
            className={`flex min-h-40 flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-5 py-6 text-center transition ${dragging ? 'border-blue-400 bg-blue-500/10' : 'border-slate-700 bg-black/20 hover:border-blue-400'}`}
          >
            <AccountAvatar size="xl" />
            <span className="flex items-center gap-2 font-semibold text-white">
              <FaCloudArrowUp className="text-blue-400" />
              {avatar ? 'Фотография выбрана' : 'Выбрать фотографию'}
            </span>
            <span className="text-xs text-gray-500">
              {avatar
                ? `${avatar.name} · ${Math.ceil(avatar.size / 1024)} КБ`
                : 'Перетащите изображение сюда или нажмите для выбора · до 5 МБ'}
            </span>
            <span className="text-xs text-gray-600">JPG, PNG, WEBP или GIF</span>
          </button>
          <Input
            required
            label="Имя"
            minLength={2}
            maxLength={80}
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
          />
          <Input
            required
            label="Логин"
            minLength={3}
            maxLength={30}
            value={username}
            hint="Латинские буквы, цифры и _"
            onChange={(event) =>
              setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
            }
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={close}>
              Отмена
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? 'Сохранение…' : 'Сохранить'}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
