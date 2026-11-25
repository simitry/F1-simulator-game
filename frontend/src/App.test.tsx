import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { App } from './App';

test('affiche le point d’entrée et la phase du projet', () => {
  const page = renderToStaticMarkup(<App />);

  expect(page).toContain('<h1>F1 Neural Racing Simulator</h1>');
  expect(page).toContain('Phase 0');
});
