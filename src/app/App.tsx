import { HashRouter } from 'react-router-dom';
import { BootSignal } from '@/features/system/BootSignal';
import { Providers } from './providers';
import { AppRoutes } from './routes';

export default function App() {
  return (
    <HashRouter>
      <Providers>
        <AppRoutes />
      </Providers>
      <BootSignal />
    </HashRouter>
  );
}
