import { useAccount, useUserRole } from '@/features/account';
import { supabase } from '@/shared/config/supabase';
import { Button, Input, Textarea, toast } from '@/shared/ui';
import { useEffect, useMemo, useState } from 'react';
import { FaBookOpen, FaFloppyDisk, FaPen, FaRotateLeft, FaXmark } from 'react-icons/fa6';
import {
  DEFAULT_DOCUMENTATION,
  isDocumentationContent,
  type DocumentationContent,
} from '../model/documentationContent';

const PAGE_SLUG = 'quick-start';
const LOCAL_DRAFT_KEY = 'documents:documentation:quick-start-draft';

function cloneDefault(): DocumentationContent {
  return JSON.parse(JSON.stringify(DEFAULT_DOCUMENTATION)) as DocumentationContent;
}

export function DocumentationPage() {
  const account = useAccount();
  const access = useUserRole();
  const [content, setContent] = useState<DocumentationContent>(cloneDefault);
  const [draft, setDraft] = useState<DocumentationContent>(cloneDefault);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!supabase || !account) return;
    void supabase
      .from('documentation_pages')
      .select('content,updated_at')
      .eq('slug', PAGE_SLUG)
      .maybeSingle()
      .then(({ data }) => {
        if (!active || !data || !isDocumentationContent(data.content)) return;
        setContent(data.content);
        setDraft(data.content);
        setUpdatedAt(data.updated_at);
      });
    return () => {
      active = false;
    };
  }, [account]);

  const visibleSections = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('ru');
    if (!needle) return content.sections;
    return content.sections.filter((section) =>
      [section.title, section.summary, section.note ?? '', ...section.steps]
        .join(' ')
        .toLocaleLowerCase('ru')
        .includes(needle),
    );
  }, [content.sections, query]);

  const beginEditing = () => {
    let next = content;
    const stored = localStorage.getItem(LOCAL_DRAFT_KEY);
    if (stored) {
      try {
        const parsed: unknown = JSON.parse(stored);
        if (isDocumentationContent(parsed)) next = parsed;
      } catch {
        localStorage.removeItem(LOCAL_DRAFT_KEY);
      }
    }
    setDraft(JSON.parse(JSON.stringify(next)) as DocumentationContent);
    setEditing(true);
  };

  const updateDraft = (next: DocumentationContent) => {
    setDraft(next);
    localStorage.setItem(LOCAL_DRAFT_KEY, JSON.stringify(next));
  };

  const save = async () => {
    if (!supabase || !account) {
      toast.error('Для публикации документации необходимо войти в аккаунт.');
      return;
    }
    setSaving(true);
    const now = new Date().toISOString();
    const { error } = await supabase.from('documentation_pages').upsert({
      slug: PAGE_SLUG,
      content: draft,
      updated_at: now,
      updated_by: account.id,
    });
    setSaving(false);
    if (error) {
      toast.error('Не удалось опубликовать текст. Проверьте SQL-миграцию документации.');
      return;
    }
    setContent(draft);
    setUpdatedAt(now);
    setEditing(false);
    localStorage.removeItem(LOCAL_DRAFT_KEY);
    toast.success('Документация опубликована.');
  };

  return (
    <div className="space-y-6 pb-12">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm uppercase tracking-[0.18em] text-blue-400">
            <FaBookOpen /> Помощь пользователю
          </div>
          <h1 className="text-3xl font-bold text-white">{content.title}</h1>
          <p className="mt-2 max-w-3xl text-gray-400">{content.subtitle}</p>
          {updatedAt && (
            <p className="mt-2 text-xs text-gray-600">
              Обновлено: {new Date(updatedAt).toLocaleString('ru-RU')}
            </p>
          )}
        </div>
        {access.role === 'superadmin' && !editing && (
          <Button variant="secondary" icon={<FaPen />} onClick={beginEditing}>
            Редактировать
          </Button>
        )}
      </header>

      {editing ? (
        <section className="space-y-5 rounded-2xl border border-blue-500/40 bg-slate-950/60 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold">Редактирование документации</h2>
              <p className="text-sm text-gray-400">Каждая строка списка станет отдельным шагом.</p>
            </div>
            <div className="flex gap-2">
              <Button
                variant="ghost"
                icon={<FaXmark />}
                onClick={() => {
                  setEditing(false);
                  setDraft(content);
                }}
              >
                Закрыть
              </Button>
              <Button
                variant="primary"
                icon={<FaFloppyDisk />}
                isLoading={saving}
                onClick={() => void save()}
              >
                Опубликовать
              </Button>
            </div>
          </div>

          <Input
            label="Заголовок страницы"
            value={draft.title}
            onChange={(event) => updateDraft({ ...draft, title: event.target.value })}
          />
          <Textarea
            label="Описание страницы"
            value={draft.subtitle}
            onChange={(event) => updateDraft({ ...draft, subtitle: event.target.value })}
          />

          {draft.sections.map((section, index) => (
            <article key={section.id} className="space-y-3 rounded-xl border border-white/10 p-4">
              <Input
                label={`Раздел ${index + 1}`}
                value={section.title}
                onChange={(event) => {
                  const sections = [...draft.sections];
                  sections[index] = { ...section, title: event.target.value };
                  updateDraft({ ...draft, sections });
                }}
              />
              <Textarea
                label="Краткое описание"
                value={section.summary}
                onChange={(event) => {
                  const sections = [...draft.sections];
                  sections[index] = { ...section, summary: event.target.value };
                  updateDraft({ ...draft, sections });
                }}
              />
              <Textarea
                label="Шаги — один пункт на строку"
                rows={Math.max(4, section.steps.length)}
                value={section.steps.join('\n')}
                onChange={(event) => {
                  const sections = [...draft.sections];
                  sections[index] = {
                    ...section,
                    steps: event.target.value.split('\n').filter((step) => step.trim()),
                  };
                  updateDraft({ ...draft, sections });
                }}
              />
              <Textarea
                label="Подсказка (необязательно)"
                value={section.note ?? ''}
                onChange={(event) => {
                  const sections = [...draft.sections];
                  sections[index] = { ...section, note: event.target.value };
                  updateDraft({ ...draft, sections });
                }}
              />
            </article>
          ))}

          <Button
            variant="ghost"
            icon={<FaRotateLeft />}
            onClick={() => updateDraft(cloneDefault())}
          >
            Вернуть исходный текст
          </Button>
        </section>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <aside className="space-y-4 lg:sticky lg:top-20">
            <Input
              aria-label="Поиск по документации"
              placeholder="Поиск по инструкции…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <nav aria-label="Разделы документации" className="rounded-xl border border-white/10 p-2">
              {content.sections.map((section, index) => (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  className="flex gap-3 rounded-lg px-3 py-2 text-sm text-gray-400 hover:bg-white/5 hover:text-white"
                >
                  <span className="text-blue-400">{String(index + 1).padStart(2, '0')}</span>
                  {section.title}
                </a>
              ))}
            </nav>
          </aside>

          <main className="space-y-5">
            {visibleSections.map((section) => (
              <article
                key={section.id}
                id={section.id}
                className="scroll-mt-24 rounded-2xl border border-slate-700 bg-slate-950/45 p-5 sm:p-6"
              >
                <div className="mb-4 flex items-start gap-4">
                  <span className="rounded-lg border border-blue-500/40 bg-blue-500/10 px-2.5 py-1 text-sm text-blue-300">
                    {String(content.sections.indexOf(section) + 1).padStart(2, '0')}
                  </span>
                  <div>
                    <h2 className="text-xl font-semibold text-white">{section.title}</h2>
                    <p className="mt-1 text-sm text-gray-400">{section.summary}</p>
                  </div>
                </div>
                <ol className="space-y-3">
                  {section.steps.map((step, stepIndex) => (
                    <li key={`${section.id}-${stepIndex}`} className="flex gap-3 text-gray-200">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-500/15 text-xs text-blue-300">
                        {stepIndex + 1}
                      </span>
                      <span className="leading-6">{step}</span>
                    </li>
                  ))}
                </ol>
                {section.note && (
                  <div className="mt-5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
                    <strong>Важно:</strong> {section.note}
                  </div>
                )}
              </article>
            ))}
            {visibleSections.length === 0 && (
              <div className="rounded-xl border border-dashed border-white/15 p-10 text-center text-gray-500">
                По вашему запросу ничего не найдено.
              </div>
            )}
          </main>
        </div>
      )}
    </div>
  );
}
