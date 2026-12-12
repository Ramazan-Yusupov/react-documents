# Основное S3-хранилище (Backblaze B2)

Supabase хранит аккаунты, роли, планы, журналы, лимиты и метаданные. Новые
оригиналы файлов сохраняются в приватном Backblaze B2 через S3-совместимый API.
Существующие файлы в Supabase Storage остаются доступными и не переносятся
автоматически.

## 1. Backblaze B2

Создайте приватный bucket и ограниченный Application Key:

- bucket: `planer-documents-files-747` (или ваше имя);
- доступ: чтение и запись;
- доступ только к выбранному bucket;
- список всех bucket отключён;
- префикс пустой.

Сохраните показанные один раз `keyID` и `applicationKey`. На странице bucket
скопируйте S3 Endpoint и регион. Пример:

```text
Endpoint: s3.eu-central-003.backblazeb2.com
Region:   eu-central-003
```

## 2. CORS

Прямые загрузки по подписанным ссылкам требуют CORS. Создайте файл
`b2-cors.json` локально (не добавляйте в Git):

```json
{
  "CORSRules": [
    {
      "AllowedOrigins": ["http://localhost:5173", "https://YOUR_PROJECT.vercel.app"],
      "AllowedMethods": ["GET", "PUT", "HEAD"],
      "AllowedHeaders": ["*"],
      "ExposeHeaders": ["ETag"],
      "MaxAgeSeconds": 3600
    }
  ]
}
```

Примените правило через AWS CLI, подставив endpoint и bucket:

```powershell
$env:AWS_ACCESS_KEY_ID="KEY_ID"
$env:AWS_SECRET_ACCESS_KEY="KEY"
aws s3api put-bucket-cors `
  --bucket planer-documents-files-747 `
  --cors-configuration file://b2-cors.json `
  --endpoint-url https://s3.endpoint.backblazeb2.com `
  --region region
```

После выполнения удалите временные переменные из терминала:

```powershell
Remove-Item Env:AWS_ACCESS_KEY_ID
Remove-Item Env:AWS_SECRET_ACCESS_KEY
```

## 3. База данных

Примените `202612120002_external_object_storage.sql` через Supabase SQL Editor
или CLI. Старые строки сохранят `storage_provider = 'supabase'`.

## 4. Supabase Secrets

Команды выполняются локально. Значения не должны попадать в Git, `.env` или
переменные `VITE_*`:

```powershell
npx supabase secrets set STORAGE_S3_ENDPOINT=https://s3.YOUR_REGION.backblazeb2.com
npx supabase secrets set STORAGE_S3_REGION=YOUR_REGION
npx supabase secrets set STORAGE_S3_ACCESS_KEY_ID=YOUR_KEY_ID
npx supabase secrets set STORAGE_S3_SECRET_ACCESS_KEY=YOUR_APPLICATION_KEY
npx supabase secrets set STORAGE_S3_BUCKET=planer-documents-files-747
```

## 5. Развёртывание

```powershell
npx supabase functions deploy material-file-storage
npx supabase functions deploy admin-users
```

Затем загрузите маленький тестовый файл, откройте его повторно и удалите. У
новой строки `material_files.storage_provider` должно быть `s3_primary`. Если
функция или секреты не настроены, клиент использует прежний Supabase Storage.

## Лимиты

Бесплатные 10 ГБ Backblaze являются общим объёмом аккаунта. Пользовательские
лимиты задаются отдельно в `account_quotas` и проверяются сервером перед выдачей
ссылки загрузки. Удалять прежние объекты из Supabase Storage можно только после
отдельной миграции с проверкой контрольных сумм.
