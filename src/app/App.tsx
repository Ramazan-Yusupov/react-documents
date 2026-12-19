import { AppProviders } from './providers/AppProviders';
import { AppRouter } from './router/AppRouter';

// Нужно создать страницу документаций быстрый старт для пользоваетлей и остальное

export function App() {
  return (
    <AppProviders>
      <AppRouter />
    </AppProviders>
  );
}
