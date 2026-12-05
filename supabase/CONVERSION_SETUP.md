# Серверная конвертация

Серверные форматы обрабатываются через CloudConvert. Ключ хранится только в Supabase Edge Functions и не попадает в Vercel или браузер.

## 1. База и Storage

Выполните SQL из `migrations/202612050002_conversion_jobs.sql` в Supabase SQL Editor.

## 2. CloudConvert

1. Создайте API key в CloudConvert Dashboard.
2. Разрешите ключу scopes `task.read` и `task.write`.
3. Не добавляйте ключ в `.env` фронтенда и не используйте префикс `VITE_`.

## 3. Edge Function

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase secrets set CLOUDCONVERT_API_KEY=YOUR_CLOUDCONVERT_KEY
supabase functions deploy convert-file
```

Функция должна требовать JWT пользователя (проверку JWT не отключать).

## 4. Проверка

1. Войдите в аккаунт приложения.
2. Откройте «Конвертация».
3. Выберите серверное направление, например PDF → DOCX.
4. После завершения появится кнопка скачивания в истории.

Исходные файлы ограничены 50 МБ. После конвертации результат копируется из временного хранилища CloudConvert в приватный Supabase Storage. Кнопка скачивания каждый раз получает новую временную ссылку Supabase, поэтому файл остаётся доступен в истории.
